/* NABIAD Sales login security options (v6.248, schema_sales_ledger_login.sql).
   The Admin turns each option on when needed (Admin → Users & Security → Sign-ins & security → Sales login security):
     email: verify the email once with a 6-digit code (or the link) mailed by Supabase Auth
     phone: verify a phone number once with an SMS code (Supabase phone change)
     2fa:   Google Authenticator (TOTP) at every sign-in, same screens as Admin / Boss
   All are off by default. The database enforces them (api_request_guard); these screens only guide the user.
   Loaded after sales.js (uses API, sb, modal, toast, bi, esc, ico, mfaBlocked from app.js). */

const slIco = n => ico(n).replace("<svg", '<svg width="18" height="18" style="vertical-align:-3px"');
const slMissingFn = e => e && (e.code === "PGRST202" || /could not find the function|does not exist|schema cache/i.test(e.message || ""));
Object.assign(SbAPI, {
  async loginStatus() { const { data, error } = await sb.rpc("my_login_status"); if (error) throw error; return data; },
  async loginPolicy() { const { data, error } = await sb.from("app_login_policy").select("sales_email, sales_phone, sales_2fa, updated_by, updated_at").eq("id", 1).maybeSingle(); if (error) throw error; return data; },
  async setLoginPolicy(p) { const { data, error } = await sb.rpc("admin_set_login_policy", { p_email: !!p.sales_email, p_phone: !!p.sales_phone, p_2fa: !!p.sales_2fa }); if (error) throw error; return data; },
  async adminLoginStatus() { const { data, error } = await sb.rpc("admin_login_status"); if (error) throw error; return data || []; },
  async resetLoginVerification(uid, what) { const { error } = await sb.rpc("admin_reset_login_verification", { p_user: uid, p_what: what }); if (error) throw error; }
});
Object.assign(DemoAPI, {
  async loginStatus() { return { policy: this._lp(), email_verified: true, phone_verified: true }; },
  _lp() { return demoStore.login_policy || { sales_email: false, sales_phone: false, sales_2fa: false }; },
  async loginPolicy() { return this._lp(); },
  async setLoginPolicy(p) { if (S.me.role !== "admin" || S.viewAs) throw writeDenied(); const before = this._lp(); demoStore.login_policy = { sales_email: !!p.sales_email, sales_phone: !!p.sales_phone, sales_2fa: !!p.sales_2fa, updated_by: S.me.name, updated_at: new Date().toISOString() }; this.aud("users", "update", "login_policy", before, { ...demoStore.login_policy, event: "login_policy_changed" }); this.save(); return demoStore.login_policy; },
  async adminLoginStatus() { return (demoStore.users || []).filter(u => u.role === "sales").map(u => ({ user_id: u.id, email_verified: false, phone_verified: false, has_2fa: false })); },
  async resetLoginVerification() { if (S.me.role !== "admin" || S.viewAs) throw writeDenied(); }
});

/* ---------- start-up gate for a sales login ---------- */
/* step 1 (before the 2FA check): read the options; an install without migration 52 has none */
async function slLoginGate() {
  if (DEMO || S.me?.role !== "sales") return null;
  try { const st = await API.loginStatus(); S.loginPolicy = st?.policy || null; return st; }
  catch (e) { if (slMissingFn(e) || !navigator.onLine) return null; console.warn("login status", e); return mfaBlocked(false); }   // offline: nothing loads anyway, the database decides
}
/* step 2 (after 2FA): email, then phone, each verified once */
async function slVerifyGate(st) {
  if (!st?.policy) return;
  if (st.policy.sales_email && !st.email_verified) {
    try { if (await API.markEmailVerified()) return location.reload(); } catch { }   // came back through the emailed link
    await slEmailScreen(st.email);
  }
  if (st.policy.sales_phone && !st.phone_verified) await slPhoneScreen(st.phone);
}
SbAPI.markEmailVerified = async () => { const { data, error } = await sb.rpc("mark_email_verified"); if (error) throw error; return data; };
DemoAPI.markEmailVerified = async () => true;

const slCard = (icon, title, body) => `<div class="login"><div class="card lkc"><div class="logo" style="margin:0 auto 10px"><img src="assets/icons/icon.svg" alt="Nabiad"></div><h2>${icon} ${title}</h2>${body}</div></div>`;
const slOut = () => { $("#sv-out").onclick = async () => { try { await API.logout(); } catch { } try { localStorage.removeItem(CACHE_KEY); } catch { } location.hash = ""; location.reload(); }; };
const slSetupErr = e => /provider|not enabled|unsupported|sms|smtp|rate limit|disabled/i.test(e?.message || "")
  ? bi("কোড পাঠানো যায়নি। SMS / Email সার্ভিস এখনো সেট করা নেই অথবা সীমা পার হয়েছে, Admin কে জানান।", "The code could not be sent. The SMS / email service is not set up yet or its limit was reached; tell the Admin.") + ` (${esc(e.message)})`
  : esc(e?.message || String(e));

function slEmailScreen(email) {
  return new Promise(() => {
    $("#app").innerHTML = slCard("✉", bi("ইমেইল ভেরিফাই করুন", "Verify your email"), `
      <div class="mut sm" style="margin:6px 0 12px">${bi(`<b>${esc(email)}</b> ঠিকানায় একটি ৬ অঙ্কের কোড পাঠানো হবে। কোডটি এখানে দিন (অথবা মেইলের লিংকে চাপুন)। এটি একবারই লাগবে।`, `A 6-digit code will be sent to <b>${esc(email)}</b>. Enter it here (or tap the link in the mail). Needed only once.`)}</div>
      <button class="btn pri" id="sv-send" style="width:100%">${bi("কোড পাঠান", "Send code")}</button>
      <input class="in big" id="sv-c" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••" style="text-align:center;letter-spacing:.4em;font-size:22px;margin-top:10px" disabled>
      <div class="hint rd" id="sv-e" role="alert"></div>
      <div class="row"><button class="btn pri" id="sv-ok" style="flex:1" disabled>${bi("ভেরিফাই", "Verify")}</button><button class="btn" id="sv-out">${bi("লগআউট", "Sign out")}</button></div>`);
    slOut();
    const c = $("#sv-c"), err = $("#sv-e");
    $("#sv-send").onclick = async e => {
      const b = e.currentTarget; b.disabled = true; err.textContent = "";
      try { const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname } }); if (error) throw error;
        c.disabled = false; $("#sv-ok").disabled = false; c.focus(); toast(bi("✔ কোড পাঠানো হয়েছে, ইমেইল দেখুন", "✔ Code sent, check your email")); setTimeout(() => { b.disabled = false; b.textContent = bi("আবার পাঠান", "Send again"); }, 60000); }
      catch (x) { b.disabled = false; err.innerHTML = slSetupErr(x); }
    };
    const go = async () => {
      const token = c.value.replace(/\D/g, ""); if (token.length !== 6) return err.textContent = bi("৬ অঙ্কের কোড দিন", "Enter the 6-digit code");
      $("#sv-ok").disabled = true;
      try { const { error } = await sb.auth.verifyOtp({ email, token, type: "email" }); if (error) throw error; await API.markEmailVerified(); toast(bi("✔ ইমেইল ভেরিফাই হয়েছে", "✔ Email verified")); location.reload(); }
      catch (x) { $("#sv-ok").disabled = false; err.textContent = /expired|invalid/i.test(x?.message || "") ? bi("কোড ভুল বা মেয়াদ শেষ", "Wrong or expired code") : (x?.message || String(x)); c.select(); }
    };
    $("#sv-ok").onclick = go; c.oninput = () => { if (c.value.replace(/\D/g, "").length === 6) go(); };
  });
}

/* Bangladesh mobile: 01XXXXXXXXX, 8801…, +8801… → +8801XXXXXXXXX */
const slPhone = s => { const d = String(s || "").replace(/\D/g, ""); const m = d.match(/^(?:880|0)?(1[3-9]\d{8})$/); return m ? "+880" + m[1] : null; };
function slPhoneScreen(phone) {
  return new Promise(() => {
    $("#app").innerHTML = slCard("📱", bi("ফোন নম্বর ভেরিফাই করুন", "Verify your phone number"), `
      <div class="mut sm" style="margin:6px 0 12px">${bi("আপনার মোবাইল নম্বর দিন, SMS এ একটি ৬ অঙ্কের কোড যাবে। এটি একবারই লাগবে।", "Enter your mobile number; a 6-digit code comes by SMS. Needed only once.")}</div>
      <input class="in big" id="sv-p" inputmode="tel" autocomplete="tel" placeholder="01XXXXXXXXX" value="${esc(phone ? "0" + String(phone).replace(/^\+?880/, "") : "")}">
      <button class="btn pri" id="sv-send" style="width:100%;margin-top:10px">${bi("কোড পাঠান", "Send code")}</button>
      <input class="in big" id="sv-c" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••" style="text-align:center;letter-spacing:.4em;font-size:22px;margin-top:10px" disabled>
      <div class="hint rd" id="sv-e" role="alert"></div>
      <div class="row"><button class="btn pri" id="sv-ok" style="flex:1" disabled>${bi("ভেরিফাই", "Verify")}</button><button class="btn" id="sv-out">${bi("লগআউট", "Sign out")}</button></div>`);
    slOut();
    const c = $("#sv-c"), err = $("#sv-e"); let num = null;
    $("#sv-send").onclick = async e => {
      const b = e.currentTarget; err.textContent = ""; num = slPhone($("#sv-p").value);
      if (!num) return err.textContent = bi("সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)", "Enter a valid mobile number (01XXXXXXXXX)");
      b.disabled = true;
      try { const { error } = await sb.auth.updateUser({ phone: num }); if (error) throw error;
        c.disabled = false; $("#sv-ok").disabled = false; c.focus(); toast(bi("✔ SMS এ কোড পাঠানো হয়েছে", "✔ Code sent by SMS")); setTimeout(() => { b.disabled = false; b.textContent = bi("আবার পাঠান", "Send again"); }, 60000); }
      catch (x) { b.disabled = false; err.innerHTML = /already|registered|exists/i.test(x?.message || "") ? bi("এই নম্বর অন্য একটি login এ আছে", "This number belongs to another login") : slSetupErr(x); }
    };
    const go = async () => {
      const token = c.value.replace(/\D/g, ""); if (token.length !== 6 || !num) return err.textContent = bi("৬ অঙ্কের কোড দিন", "Enter the 6-digit code");
      $("#sv-ok").disabled = true;
      try { const { error } = await sb.auth.verifyOtp({ phone: num, token, type: "phone_change" }); if (error) throw error; toast(bi("✔ ফোন ভেরিফাই হয়েছে", "✔ Phone verified")); location.reload(); }
      catch (x) { $("#sv-ok").disabled = false; err.textContent = /expired|invalid/i.test(x?.message || "") ? bi("কোড ভুল বা মেয়াদ শেষ", "Wrong or expired code") : (x?.message || String(x)); c.select(); }
    };
    $("#sv-ok").onclick = go; c.oninput = () => { if (c.value.replace(/\D/g, "").length === 6) go(); };
  });
}

/* ---------- Admin: Sales login security card (Sign-ins & security) ---------- */
const SL_OPTS = [
  ["sales_email", "✉", ["ইমেইল ভেরিফাই", "Email verification"], ["একবার ইমেইলে আসা ৬ অঙ্কের কোড দিয়ে। চালুর আগে: Supabase → Authentication → SMTP এ নিজস্ব মেইল সার্ভিস, আর Magic Link template এ {{ .Token }}।", "Once, with a 6-digit code sent by email. Before turning on: Supabase → Authentication → SMTP with your own mail service, and {{ .Token }} in the Magic Link template."], "email_verified"],
  ["sales_phone", "📱", ["ফোন (SMS) ভেরিফাই", "Phone (SMS) verification"], ["একবার SMS কোড দিয়ে। চালুর আগে: Supabase → Authentication → Providers → Phone এ একটি SMS provider (খরচ আছে)।", "Once, with an SMS code. Before turning on: an SMS provider in Supabase → Authentication → Providers → Phone (it costs per SMS)."], "phone_verified"],
  ["sales_2fa", "🔐", ["Google Authenticator 2FA", "Google Authenticator 2FA"], ["প্রতিবার login এ ফোনের অ্যাপের ৬ অঙ্কের কোড। কোনো খরচ বা সেটআপ লাগে না।", "A 6-digit code from the phone app at every sign-in. No cost or setup needed."], "has_2fa"]];
async function salesLoginPolicyCard(box) {
  if (!box || S.me?.role !== "admin" || S.viewAs) return;
  let pol, st, all;
  try { [pol, st, all] = await Promise.all([API.loginPolicy(), API.adminLoginStatus(), API.users()]); }
  catch (e) { box.innerHTML = slMissingFn(e) || /app_login_policy/.test(e?.message || "") ? `<div class="card"><h3>${slIco("shield")} ${bi("Sales login security", "Sales login security")}</h3><div class="mut sm">${bi("আগে schema_sales_ledger_login.sql চালাতে হবে।", "Run schema_sales_ledger_login.sql first.")}</div></div>` : ""; return; }
  pol = pol || {}; const users = (all || []).filter(u => u.role === "sales"), byId = new Map(st.map(r => [r.user_id, r]));
  const draw = () => {
    box.innerHTML = `<div class="card sl-lp"><h3>${slIco("shield")} ${bi("Sales login security", "Sales login security")}</h3>
      <p class="mut xs">${bi("শুধু Sales login এর জন্য। যেটা চালু করবেন, Sales team এর প্রত্যেককে পরের বার app খোলার সময় সেটা করতে হবে; না করা পর্যন্ত database কোনো পার্টি বা লেজার দেখাবে না। Admin, Boss, Staff এ কোনো বদল নেই।", "Sales logins only. Whatever you turn on, each Sales member must complete the next time they open the app; until then the database shows no party or ledger. No change for Admin, Boss or Staff.")}</p>
      <div class="sl-opts" style="display:grid;gap:10px;margin:12px 0">${SL_OPTS.map(([k, ic, lab, hint, stk]) => `<div class="euac"><div><b>${ic} ${bi(...lab)}</b><div class="mut xs">${esc(bi(...hint))}</div><div class="xs" style="margin-top:2px">${bi("সম্পন্ন", "Done")}: <b>${st.filter(r => r[stk]).length} / ${st.length}</b></div></div><label class="sw"><input type="checkbox" data-lp="${k}" ${pol[k] ? "checked" : ""}><i></i></label></div>`).join("")}</div>
      ${users.length ? `<div class="tw cards"><table><thead><tr><th>${bi("Sales login", "Sales login")}</th><th>Email</th><th>${bi("ফোন", "Phone")}</th><th>2FA</th><th></th></tr></thead><tbody>${users.map(u => { const r = byId.get(u.id) || {}, y = v => v ? `<span class="tag ok">✓</span>` : `<span class="tag off">—</span>`;
        return `<tr><td>${esc(u.name || u.email)}</td><td>${y(r.email_verified)}</td><td>${y(r.phone_verified)}${r.phone ? ` <span class="mut xs">${esc(r.phone)}</span>` : ""}</td><td>${y(r.has_2fa)}</td><td>${r.email_verified ? `<button class="btn sm" data-rv="email" data-u="${esc(u.id)}">${bi("Email রিসেট", "Reset email")}</button>` : ""}${r.phone_verified ? ` <button class="btn sm" data-rv="phone" data-u="${esc(u.id)}">${bi("ফোন রিসেট", "Reset phone")}</button>` : ""}</td></tr>`; }).join("")}</tbody></table></div>` : ""}
      <div class="mut xs" style="margin-top:6px">${pol.updated_at ? bi(`শেষ বদল: ${[esc(pol.updated_by || ""), dmy(String(pol.updated_at).slice(0, 10))].filter(Boolean).join(" · ")}`, `Last change: ${[esc(pol.updated_by || ""), dmy(String(pol.updated_at).slice(0, 10))].filter(Boolean).join(" · ")}`) : ""}</div>
      <div class="row" style="margin-top:8px"><button class="btn pri" id="lp-save" type="button" disabled>${ico("save")} ${bi("সেভ", "Save")}</button></div></div>`;
    const cur = () => Object.fromEntries(SL_OPTS.map(([k]) => [k, $(`[data-lp="${k}"]`, box).checked]));
    box.querySelectorAll("[data-lp]").forEach(i => i.onchange = () => { $("#lp-save", box).disabled = SL_OPTS.every(([k]) => !!pol[k] === cur()[k]); });
    $("#lp-save", box).onclick = async e => {
      const next = cur(), on = SL_OPTS.filter(([k]) => next[k] && !pol[k]).map(([, , lab]) => bi(...lab));
      if (on.length && !ask(bi(`চালু হবে: ${on.join(", ")}। Sales team কে পরের বার app খোলার সময় verify করতে হবে। চালু করবেন?`, `Turning on: ${on.join(", ")}. The Sales team must verify the next time they open the app. Turn on?`))) return;
      e.currentTarget.disabled = true;
      try { await API.setLoginPolicy(next); pol = { ...pol, ...next, updated_by: S.me.name, updated_at: new Date().toISOString() }; toast(bi("✔ সেভ হয়েছে", "✔ Saved")); draw(); }
      catch (x) { e.currentTarget.disabled = false; toast(x.message || String(x), "err"); }
    };
    box.querySelectorAll("[data-rv]").forEach(b => b.onclick = async () => {
      if (!ask(bi("এই login কে আবার verify করতে হবে। রিসেট করবেন?", "This login will have to verify again. Reset?"))) return;
      try { await API.resetLoginVerification(b.dataset.u, b.dataset.rv); st = await API.adminLoginStatus(); byId.clear(); st.forEach(r => byId.set(r.user_id, r)); toast(bi("✔ রিসেট হয়েছে", "✔ Reset done")); draw(); }
      catch (x) { toast(x.message || String(x), "err"); }
    });
  };
  draw();
}
