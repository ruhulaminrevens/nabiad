"""Fake Tally HTTP server for tests. Mimics the shape of standard XML exports; not a copy of any real company."""
import datetime as dt, re, threading
from http.server import BaseHTTPRequestHandler, HTTPServer

LEDGERS = """<ENVELOPE><BODY><IMPORTDATA><REQUESTDATA>
<TALLYMESSAGE xmlns:UDF="TallyUDF"><LEDGER NAME="Cash" RESERVEDNAME=""><PARENT>Cash-in-Hand</PARENT><OPENINGBALANCE>-1,500.00</OPENINGBALANCE></LEDGER></TALLYMESSAGE>
<TALLYMESSAGE xmlns:UDF="TallyUDF"><LEDGER NAME="Test Party &amp; Co"><PARENT>Sundry Debtors</PARENT></LEDGER></TALLYMESSAGE>
<TALLYMESSAGE xmlns:UDF="TallyUDF"><LEDGER NAME="Test Factory Ltd."><PARENT>Sundry Creditors</PARENT></LEDGER></TALLYMESSAGE>
</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>"""

GROUPS = """<ENVELOPE><BODY><IMPORTDATA><REQUESTDATA>
<TALLYMESSAGE xmlns:UDF="TallyUDF"><GROUP NAME="Indirect Expenses" RESERVEDNAME="Indirect Expenses"><PARENT>&#4; Primary</PARENT></GROUP></TALLYMESSAGE>
<TALLYMESSAGE xmlns:UDF="TallyUDF"><GROUP NAME="Area All Expenses"><PARENT>Indirect Expenses</PARENT></GROUP></TALLYMESSAGE>
<TALLYMESSAGE xmlns:UDF="TallyUDF"><GROUP NAME="Sundry Debtors" RESERVEDNAME="Sundry Debtors"><PARENT>Current Assets</PARENT></GROUP></TALLYMESSAGE>
<TALLYMESSAGE xmlns:UDF="TallyUDF"><GROUP NAME="Current Assets" RESERVEDNAME="Current Assets"><PARENT></PARENT></GROUP></TALLYMESSAGE>
</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>"""
STOCK = """<ENVELOPE><DSPACCNAME><DSPDISPNAME>Finished Goods</DSPDISPNAME></DSPACCNAME><DSPSTKINFO><DSPSTKCL><DSPCLQTY>10 pcs</DSPCLQTY><DSPCLRATE>100</DSPCLRATE><DSPCLAMTA>-1000.00</DSPCLAMTA></DSPSTKCL></DSPSTKINFO>
<DSPACCNAME><DSPDISPNAME>Raw Materials</DSPDISPNAME></DSPACCNAME><DSPSTKINFO><DSPSTKCL><DSPCLQTY></DSPCLQTY><DSPCLRATE></DSPCLRATE><DSPCLAMTA>-2,500.50</DSPCLAMTA></DSPSTKCL></DSPSTKINFO></ENVELOPE>"""


def voucher(guid, date, vtype, no, narr, entries, cancelled="No"):
    ents = "".join(f"<ALLLEDGERENTRIES.LIST><LEDGERNAME>{n}</LEDGERNAME><AMOUNT>{a}</AMOUNT></ALLLEDGERENTRIES.LIST>" for n, a in entries)
    return (f'<TALLYMESSAGE xmlns:UDF="TallyUDF"><VOUCHER REMOTEID="{guid}" VCHTYPE="{vtype}" ACTION="Create">'
            f"<DATE>{date}</DATE><GUID>{guid}</GUID><VOUCHERTYPENAME>{vtype}</VOUCHERTYPENAME><VOUCHERNUMBER>{no}</VOUCHERNUMBER>"
            f"<NARRATION>{narr}</NARRATION><ALTERID>{no}</ALTERID><ISCANCELLED>{cancelled}</ISCANCELLED>{ents}</VOUCHER></TALLYMESSAGE>")

VOUCHERS = [
    voucher("g-1", "20261102", "Receipt", 1, "Collection &#4;ctrl", [("Cash", "-1500.00"), ("Test Party &amp; Co", "1500.00")]),
    voucher("g-2", "20261104", "Journal", 2, "to factory", [("Test Factory Ltd.", "-9000.00"), ("Cash", "9000.00")]),
    voucher("g-3", "20261110", "Payment", 3, "cancelled one", [("Test Party &amp; Co", "-200.00"), ("Cash", "200.00")], "Yes"),
]

class Handler(BaseHTTPRequestHandler):
    log = []
    ignore_dates = False
    drop = set()          # GUIDs Tally "no longer has" (deleted vouchers)
    crash_after = None  # int: close the connection once this many requests were served
    stock_dates = []    # dates asked in Stock Summary requests
    marks = (1, 3)      # (AltMstId, AltVchId); None = a Tally that does not send them
    company_guid = None # the same GUID under a new company name = the company was renamed
    ledgers = groups = vouchers = None   # replace the standard answers
    loaded = None       # set of company names Tally has open; None = every company is loaded
    trial = None        # (company, day) -> {ledger: balance}, negative = debit
    books = None        # {company: (BooksFrom, StartingFrom)} as Tally writes them, e.g. ("20160401", "20250401")
    guids = None        # {company: GUID}; two names with one GUID are the same book

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", 0))).decode("utf-8")
        Handler.log.append(body)
        if Handler.crash_after is not None and len(Handler.log) > Handler.crash_after:
            self.connection.close(); return
        rid = re.search(r"<ID[^>]*>(.*?)</ID>", body).group(1)
        cm = re.search(r"<SVCURRENTCOMPANY>(.*?)</SVCURRENTCOMPANY>", body)
        cname = cm.group(1).replace("&amp;", "&") if cm else None
        if rid == "List of Companies":
            names = sorted(Handler.loaded or [])
            out = "<ENVELOPE><BODY><DATA><COLLECTION>" + "".join(
                f'<COMPANY NAME="{n.replace("&", "&amp;")}"><NAME>{n.replace("&", "&amp;")}</NAME></COMPANY>' for n in names) + "</COLLECTION></DATA></BODY></ENVELOPE>"
        elif Handler.loaded is not None and cname is not None and cname not in Handler.loaded:
            out = "<RESPONSE><LINEERROR>Could not set 'SVCurrentCompany' to '%s'</LINEERROR></RESPONSE>" % cname
        elif "<TYPE>Object</TYPE>" in body and "<FETCH>BooksFrom</FETCH>" in body:   # Books beginning of one company
            bf, fy = Handler.books.get(cname, ("", "")) if Handler.books is not None else ("20261101", "20261101")
            guid = (Handler.guids or {}).get(cname, "co-" + (cname or ""))
            # the real Tally sends object counts first, one of them also called COMPANY
            out = (f'<ENVELOPE><BODY><DESC><CMPINFO><COMPANY>0</COMPANY><GROUP>0</GROUP></CMPINFO></DESC><DATA><TALLYMESSAGE><COMPANY NAME="{cm.group(1)}"><GUID>{guid}</GUID>'
                   f'<BOOKSFROM TYPE="Date">{bf}</BOOKSFROM><STARTINGFROM TYPE="Date">{fy}</STARTINGFROM></COMPANY></TALLYMESSAGE></DATA></BODY></ENVELOPE>')
        elif "<TYPE>Object</TYPE>" in body:   # the change counters of one company
            if Handler.marks is None:
                out = "<ENVELOPE><BODY><DATA></DATA></BODY></ENVELOPE>"
            else:
                mst, vch = Handler.marks
                out = (f'<ENVELOPE><BODY><DATA><TALLYMESSAGE><COMPANY NAME="{cm.group(1)}"><GUID>co-{Handler.company_guid or cm.group(1)}</GUID>'
                       f'<ALTMSTID TYPE="Number"> {mst}</ALTMSTID><ALTVCHID TYPE="Number"> {vch}</ALTVCHID></COMPANY></TALLYMESSAGE></DATA></BODY></ENVELOPE>')
        elif rid == "Trial Balance":   # ledger-wise, as the real Tally answers: a name, then its debit (negative) or credit
            to = dt.datetime.strptime(re.search(r"<SVTODATE>(.*?)</SVTODATE>", body).group(1), "%d-%b-%Y").date()
            rows = (Handler.trial or (lambda company, day: {}))(cname, to)
            out = "<ENVELOPE>" + "".join(
                f"<DSPACCNAME><DSPDISPNAME>{n.replace('&', '&amp;')}</DSPDISPNAME></DSPACCNAME><DSPACCINFO><DSPCLDRAMT><DSPCLDRAMTA>{a if a < 0 else ''}</DSPCLDRAMTA></DSPCLDRAMT>"
                f"<DSPCLCRAMT><DSPCLCRAMTA>{a if a > 0 else ''}</DSPCLCRAMTA></DSPCLCRAMT></DSPACCINFO>" for n, a in rows.items()) + "</ENVELOPE>"
        elif rid == "List of Accounts" and "<ACCOUNTTYPE>Groups</ACCOUNTTYPE>" in body:
            out = Handler.groups or GROUPS
        elif rid == "List of Accounts":
            out = Handler.ledgers or LEDGERS
        elif rid == "Stock Summary":
            m = re.search(r"<SVCURRENTDATE>(.*?)</SVCURRENTDATE>", body)
            Handler.stock_dates.append(m.group(1) if m else None)
            out = STOCK
        elif rid == "Day Book":
            import datetime as _dt
            m = re.search(r"<SVCURRENTDATE>(.*?)</SVCURRENTDATE>", body)
            day = _dt.datetime.strptime(m.group(1), "%d-%b-%Y").strftime("%Y%m%d") if m else "20261110"
            if Handler.ignore_dates:
                day = "20261110"   # simulate a Tally that ignores the requested date
            hit = [v for v in (VOUCHERS if Handler.vouchers is None else Handler.vouchers) if re.search(r"<DATE>(\d+)", v).group(1) == day
                   and re.search(r"<GUID>(.*?)</GUID>", v).group(1) not in Handler.drop]  # real Tally follows SVCURRENTDATE
            out = "<ENVELOPE><BODY><IMPORTDATA><REQUESTDATA>" + "".join(hit) + "</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>"
        elif rid == "Voucher Register":   # follows the range, as the real Tally does
            f, t = (dt.datetime.strptime(re.search(rf"<{k}>(.*?)</{k}>", body).group(1), "%d-%b-%Y").strftime("%Y%m%d") for k in ("SVFROMDATE", "SVTODATE"))
            hit = [v for v in (VOUCHERS if Handler.vouchers is None else Handler.vouchers) if Handler.ignore_dates or f <= re.search(r"<DATE>(\d+)", v).group(1) <= t]
            out = "<ENVELOPE><BODY><IMPORTDATA><REQUESTDATA>" + "".join(hit) + "</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>"
        else:
            out = "<ENVELOPE>unknown report</ENVELOPE>"
        data = out.encode("utf-8")
        self.send_response(200); self.send_header("Content-Length", str(len(data))); self.end_headers(); self.wfile.write(data)

    def log_message(self, *a): pass

def start():
    Handler.log = []; Handler.stock_dates = []; Handler.crash_after = None; Handler.ignore_dates = False; Handler.drop = set(); Handler.loaded = None
    Handler.marks = (1, 3); Handler.company_guid = Handler.ledgers = Handler.groups = Handler.vouchers = None
    srv = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, Handler
