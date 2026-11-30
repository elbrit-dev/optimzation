// Web Page "settlement-closing" (/settlement-closing) -- SCRIPT (30 Nov 2026, the user).
// Settlement bills are paid WITH THE SALARY, like the field TA/DA: the month's bills by
// employee -- in approval (with whom), approved and waiting for the closing, closed (their
// Additional Salary), rejected -- and the Final closing that turns the approved ones into
// one Additional Salary per employee ("Settlement Reimbursement").
// Data + action: Server Script "Settlement Closing API" (/api/method/settlement_closing).
(function () {
  function start() {
    var root = document.getElementById("sp");
    if (!root) return;
    var $ = function (s) { return root.querySelector(s); };
    var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
    var inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 2 });
    var money = function (v) { return inr.format(v || 0); };
    var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var dfmt = function (d) { if (!d) return ""; var p = String(d).slice(0, 10).split("-"); return p[2] + " " + MON[+p[1] - 1] + " " + p[0]; };
    var mfmt = function (m) { var p = String(m).split("-"); return MON[+p[1] - 1] + " " + p[0]; };
    var plural = function (n, w, ws) { return n + " " + (n === 1 ? w : (ws || w + "s")); };
    var STAGE = { waiting: "In approval", approved: "Approved · to close", closed: "Closed", rejected: "Rejected", booked: "Booked (bank)" };
    var TONE = { waiting: "var(--warn)", approved: "#1f4fbf", closed: "var(--good)", rejected: "var(--brand-text)", booked: "var(--ink2)" };
    var data = { bills: [], employees: [] }, picked = {}, open = {}, query = "", stage = "", type = "", hq = "";
    var now = new Date();
    var month = now.getFullYear() + "-" + ("0" + (now.getMonth() + 1)).slice(-2);

    function api(method, params) {
      var hdr = { Accept: "application/json" };
      var opt = { credentials: "same-origin", headers: hdr };
      var url = "/api/method/settlement_closing";
      if (method === "GET") url += "?" + new URLSearchParams(params).toString();
      else {
        hdr["Content-Type"] = "application/x-www-form-urlencoded";
        if (window.frappe && window.frappe.csrf_token) hdr["X-Frappe-CSRF-Token"] = window.frappe.csrf_token;
        opt.method = "POST";
        opt.body = new URLSearchParams(params).toString();
      }
      return fetch(url, opt).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (r.ok) return j.message || {};
          var msg = "";
          try { msg = JSON.parse(JSON.parse(j._server_messages)[0]).message; } catch (e) { msg = j.exception || ("Error " + r.status); }
          var err = new Error(String(msg).replace(/<[^>]+>/g, ""));
          err.denied = r.status === 403 || j.exc_type === "PermissionError";
          throw err;
        });
      });
    }

    function dialog(title, html, yesText, onYes, wide) {
      $(".sp-dialog").classList.toggle("sp-wide", !!wide);
      $("[data-mtitle]").textContent = title;
      $("[data-mbody]").innerHTML = html;
      $("[data-myes]").textContent = yesText || "OK";
      $("[data-mno]").hidden = !onYes;
      $("[data-modal]").hidden = false;
      $("[data-myes]").onclick = function () { $("[data-modal]").hidden = true; if (onYes) onYes(); };
      $("[data-mno]").onclick = function () { $("[data-modal]").hidden = true; };
      $("[data-myes]").focus();
    }

    function load() {
      $("[data-sub]").textContent = "Loading…";
      $("[data-month]").value = month;
      return api("GET", { action: "month", month: month }).then(function (m) {
        data = m;
        picked = {};
        var hqs = {};
        (m.employees || []).forEach(function (e) { if (e.hq) hqs[e.hq] = 1; });
        var sel = $("[data-hq]"), keep = sel.value;
        sel.innerHTML = '<option value="">All HQs</option>' + Object.keys(hqs).sort().map(function (h) { return '<option value="' + esc(h) + '">' + esc(h) + "</option>"; }).join("");
        sel.value = hqs[keep] ? keep : "";
        hq = sel.value;
        render();
      }).catch(function (e) {
        if (e.denied) {
          root.innerHTML = '<div class="sp-panel sp-empty"><h2>This page is for Accounts and the CEO</h2><p class="sp-note">Log in with your Accounts login to close settlements.</p>'
            + '<p><a class="sp-btn sp-primary" href="/login?redirect-to=/settlement-closing">Log in</a></p></div>';
        } else $("[data-sub]").textContent = "Could not load: " + e.message + " — press Refresh.";
      });
    }

    function billsShown() {
      return (data.bills || []).filter(function (b) {
        if (stage && b.stage !== stage) return false;
        if (type && b.type !== type) return false;
        return true;
      });
    }
    function empRows() {
      var by = {};
      (data.employees || []).forEach(function (e) { by[e.employee] = { e: e, bills: [], sum: { waiting: 0, approved: 0, closed: 0, rejected: 0, booked: 0 } }; });
      billsShown().forEach(function (b) { var x = by[b.employee]; if (!x) return; x.bills.push(b); x.sum[b.stage] += b.amount; });
      return Object.keys(by).map(function (k) { return by[k]; }).filter(function (x) {
        if (!x.bills.length) return false;
        if (hq && x.e.hq !== hq) return false;
        if (query && (x.e.employee_name + " " + x.e.employee + " " + x.e.hq).toLowerCase().indexOf(query) < 0) return false;
        return true;
      }).sort(function (a, b) { return b.sum.approved - a.sum.approved || a.e.employee_name.localeCompare(b.e.employee_name); });
    }

    function summary() {
      var t = { waiting: [0, 0], approved: [0, 0], closed: [0, 0], rejected: [0, 0] };
      (data.bills || []).forEach(function (b) { if (t[b.stage]) { t[b.stage][0] += b.amount; t[b.stage][1]++; } });
      ["approved", "waiting", "closed", "rejected"].forEach(function (k) {
        $('[data-k="' + k + '"]').textContent = money(t[k][0]);
        $('[data-k="' + k + '_sub"]').textContent = plural(t[k][1], "bill");
      });
      $("[data-sub]").textContent = "Settlement bills of " + mfmt(month) + " — by the month the CEO approved them (or sent, while still in approval). Approved bills are paid with the salary after the Final closing.";
    }

    var CARET = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
    var cell = function (v) { return v ? '<span class="sp-amt">' + money(v) + "</span>" : '<span class="sp-sub">–</span>'; };

    // the bill check's risk (score 90+ Low, 70-89 Medium, under 70 High), as on the Field Expenses page
    var RISK = { Low: ["Low risk", "#067647", "#ecfdf3"], Medium: ["Medium risk", "#b54708", "#fffaeb"], High: ["High risk", "#b42318", "#fef3f2"] };
    var riskOf = function (b) { return b.risk || (b.score ? (b.score >= 90 ? "Low" : b.score >= 70 ? "Medium" : "High") : ""); };
    var riskPill = function (k, score) {
      var r = RISK[k];
      return r ? '<span class="sc-pill" style="color:' + r[1] + ";background:" + r[2] + '">' + r[0] + (score ? " · " + Math.round(score) : "") + "</span>" : "";
    };
    var worst = function (bills) {
      var rank = { Low: 1, Medium: 2, High: 3 }, w = "";
      bills.forEach(function (b) { var k = riskOf(b); if (k && (!w || rank[k] > rank[w])) w = k; });
      return w;
    };
    var shortAt = function (s) { if (!s) return ""; var d = dfmt(s); return s.length > 10 ? d + " " + s.slice(11, 16) : d; };

    // one bill in full: who approved it and when, what the bill check read, and anything to look at
    function detail(b) {
      var trail = (b.steps || []).map(function (s, i, all) {
        var cur = b.stage === "waiting" && !s.decision && (i === 0 || all[i - 1].decision);
        var cls = s.decision === "Approved" ? "ok" : s.decision === "Rejected" ? "no" : s.decision === "Skipped" ? "skip" : cur ? "now" : "next";
        var mark = { ok: "✓", no: "✕", skip: "↷", now: "●", next: "○" }[cls];
        return '<li class="sc-step ' + cls + '"><span class="sc-mark">' + mark + "</span><span><b>" + esc(s.level) + "</b> " + esc(s.name)
          + '<span class="sp-sub">' + (s.decision ? esc(s.decision) + " · " + shortAt(s.on) : cur ? "waiting" : "next") + "</span>"
          + (s.note ? '<span class="sp-sub sc-note">“' + esc(s.note) + "”</span>" : "") + "</span></li>";
      }).join("");
      var diff = function (a, b2) { return a && b2 && String(a) !== String(b2); };
      var readRows = [
        ["Amount", money(b.amount), b.read_amount ? money(b.read_amount) : "", b.read_amount && Math.abs(b.read_amount - b.amount) > 0.5],
        ["Date", dfmt(b.date), b.read_date ? dfmt(b.read_date) : "", diff(b.read_date, b.date)],
        ["Vendor", "", esc(b.read_vendor || ""), false],
      ].filter(function (r) { return r[1] || r[2]; }).map(function (r) {
        return "<tr><td>" + r[0] + '</td><td class="mono">' + (r[1] || "–") + '</td><td class="mono' + (r[3] ? " sc-bad" : "") + '">' + (r[2] || "–") + "</td></tr>";
      }).join("");
      var notes = [];
      if (b.dup) notes.push('<span class="sc-flag">Repeat of a bill ' + (b.dup.same ? "this employee" : "claimed by " + esc(b.dup.who)) + " already claimed" + (b.dup.where ? " (" + esc(b.dup.where) + ")" : "") + (b.dup.why ? " — " + esc(b.dup.why) : "") + "</span>");
      if (b.hand_note) notes.push("<span><b>Handwritten bill:</b> " + esc(b.hand_note) + "</span>");
      if (b.review) notes.push('<span class="sc-bad">' + esc(b.review) + "</span>");
      if (b.doctor) notes.push("<span><b>Doctor:</b> " + esc(b.doctor) + (b.service ? " · service " + esc(b.service) : "") + (b.service_date ? " · done " + dfmt(b.service_date) : "") + "</span>");
      var links = (b.photo ? '<a href="' + esc(b.photo) + '" data-photo="' + esc(b.photo) + '" data-ptitle="' + esc(b.employee_name + " · " + b.title + " · " + money(b.amount)) + '">Bill photo</a>' : "")
        + (b.proof ? '<a href="' + esc(b.proof) + '" data-photo="' + esc(b.proof) + '" data-ptitle="' + esc("Payment proof · " + b.title) + '">Payment proof</a>' : "")
        + '<a class="mono" href="/app/settlement-expense/' + encodeURIComponent(b.bill) + '" target="_blank">' + esc(b.bill) + "</a>"
        + '<a class="mono" href="/app/settlement-request/' + encodeURIComponent(b.request) + '" target="_blank">' + esc(b.request) + "</a>";
      return '<tr class="sc-detail"><td></td><td colspan="7"><div class="sc-grid">'
        + '<div><span class="sc-h">Approval</span><ol class="sc-trail">' + (trail || '<li class="sp-sub">No approval steps</li>') + "</ol></div>"
        + '<div><span class="sc-h">Bill check ' + riskPill(riskOf(b), b.score) + "</span>"
        + (b.reason ? '<p class="sc-reason">' + esc(b.reason) + "</p>" : "")
        + (readRows ? '<table class="sc-read"><tr><td></td><td>Entered</td><td>Read off the bill</td></tr>' + readRows + "</table>" : "") + "</div>"
        + '<div><span class="sc-h">Notes</span><div class="sc-notes">' + (notes.join("") || '<span class="sp-sub">Nothing to flag</span>') + '</div><div class="sp-doclinks sc-links">' + links + "</div></div>"
        + "</div></td></tr>";
    }

    function rowHtml(x) {
      var e = x.e, on = !!picked[e.employee], can = x.sum.approved > 0;
      var w = worst(x.bills), flagged = x.bills.filter(function (b) { return b.dup || (b.score && b.score < 90); }).length;
      var main = '<tr class="sp-row' + (on ? " on" : "") + '">'
        + '<td class="c"><input type="checkbox" data-pick="' + esc(e.employee) + '"' + (on ? " checked" : "") + (can ? "" : " disabled") + ' aria-label="' + esc("Close " + e.employee_name) + '"></td>'
        + '<td><div class="sp-who"><button class="sp-caret' + (open[e.employee] ? " open" : "") + '" data-open="' + esc(e.employee) + '" aria-label="' + esc("Show " + e.employee_name + "'s bills") + '">' + CARET + "</button>"
        + '<div><span class="sp-name">' + esc(e.employee_name) + "</span> " + riskPill(w) + (flagged ? ' <span class="sc-pill sc-flagpill">' + plural(flagged, "bill") + " to look at</span>" : "")
        + '<span class="sp-sub mono">' + esc(e.employee) + (e.designation ? " · " + esc(e.designation) : "") + "</span></div></div></td>"
        + "<td>" + esc(e.hq || "–") + "</td>"
        + '<td class="r">' + cell(x.sum.waiting) + "</td>"
        + '<td class="r sp-total">' + cell(x.sum.approved) + "</td>"
        + '<td class="r">' + cell(x.sum.closed) + "</td>"
        + '<td class="r">' + cell(x.sum.rejected) + "</td>"
        + '<td class="r">' + x.bills.length + "</td></tr>";
      if (!open[e.employee]) return main;
      return main + x.bills.map(function (b) {
        var where = b.stage === "waiting" ? "with " + esc(b.with || "—") + (b.with_level ? " (" + esc(b.with_level) + ")" : "")
          : b.stage === "closed" ? '<a class="mono" href="/app/additional-salary/' + encodeURIComponent(b.additional_salary) + '" target="_blank">' + esc(b.additional_salary) + "</a>"
          : b.stage === "booked" ? '<a class="mono" href="/app/journal-entry/' + encodeURIComponent(b.journal_entry) + '" target="_blank">' + esc(b.journal_entry) + "</a>"
          : b.stage === "approved" ? "approved " + dfmt(b.approved_on) : "";
        return '<tr class="sp-doc"><td></td><td colspan="3"><span class="sp-tag">' + esc(b.type) + "</span><b>" + esc(b.title) + '</b> <span class="sp-sub" style="display:inline">· ' + dfmt(b.date)
          + (b.kind ? " · " + esc(b.kind) : "") + (b.doctor ? " · " + esc(b.doctor) : "") + "</span> " + riskPill(riskOf(b), b.score) + "</td>"
          + '<td colspan="3"><span style="color:' + TONE[b.stage] + ';font-weight:500">' + STAGE[b.stage] + '</span> <span class="sp-sub" style="display:inline">' + where + "</span></td>"
          + '<td class="r sp-amt">' + money(b.amount) + "</td></tr>" + detail(b);
      }).join("");
    }

    function render() {
      summary();
      var list = empRows();
      $("[data-rows]").innerHTML = list.length ? list.map(rowHtml).join("")
        : '<tr><td colspan="8" class="sp-empty">' + ((data.bills || []).length ? "No one matches. Clear the filters." : "No settlement bills in " + mfmt(month) + ".") + "</td></tr>";
      $("[data-regnote]").textContent = plural(list.length, "employee") + " · " + mfmt(month);
      var can = list.filter(function (x) { return x.sum.approved > 0; });
      $("[data-all]").checked = can.length > 0 && can.every(function (x) { return picked[x.e.employee]; });
      run();
    }

    // the Final closing: the ticked employees, or everyone with approved bills this month
    function closingSet() {
      var all = {}, ticked = Object.keys(picked).length > 0;
      (data.bills || []).forEach(function (b) {
        if (b.stage !== "approved" || (ticked && !picked[b.employee])) return;
        var x = all[b.employee] || { employee: b.employee, employee_name: b.employee_name, amount: 0, bills: 0 };
        x.amount += b.amount; x.bills++;
        all[b.employee] = x;
      });
      return { list: Object.keys(all).map(function (k) { return all[k]; }), ticked: ticked };
    }
    function run() {
      var s = closingSet(), amt = s.list.reduce(function (a, x) { return a + x.amount; }, 0);
      $("[data-runtotal]").textContent = money(amt);
      $("[data-runinfo]").textContent = s.list.length ? plural(s.list.length, "employee") + (s.ticked ? " ticked" : " with approved bills in " + mfmt(month)) : "No approved bill waiting for the closing.";
      $("[data-payroll]").textContent = data.payroll_date ? "Paid with the salary: payroll date " + dfmt(data.payroll_date) + " · component " + (data.component || "") : "";
      $("[data-runwarn]").hidden = data.component_ready !== false;
      $("[data-runwarn]").textContent = data.component_ready === false ? "The salary component " + (data.component || "") + " is missing in the ERP — tell IT before closing." : "";
      $("[data-close]").textContent = s.list.length ? "Final closing · " + money(amt) : "Final closing";
      $("[data-close]").disabled = !s.list.length || data.component_ready === false;
    }

    function close() {
      var s = closingSet();
      if (!s.list.length) return;
      var amt = s.list.reduce(function (a, x) { return a + x.amount; }, 0);
      dialog("Final closing for " + mfmt(month) + "?",
        "<p><b>" + money(amt) + "</b> to <b>" + plural(s.list.length, "employee") + "</b> as Additional Salary (payroll " + dfmt(data.payroll_date) + ").</p>"
        + "<table>" + s.list.map(function (x) { return "<tr><td>" + esc(x.employee_name) + '</td><td class="sp-sub">' + plural(x.bills, "bill") + '</td><td class="mono" style="text-align:right">' + money(x.amount) + "</td></tr>"; }).join("") + "</table>"
        + '<p class="sp-note">Bills still in approval are not included; they are closed in a later run.</p>',
        "Close and send to payroll", function () {
          $("[data-close]").disabled = true;
          $("[data-close]").textContent = "Closing…";
          var params = { action: "close", month: month };
          if (s.ticked) params.employees = s.list.map(function (x) { return x.employee; }).join(",");
          api("POST", params).then(function (m) {
            dialog("Closed for payroll",
              "<table>" + (m.closed || []).map(function (d) {
                return "<tr><td><b>" + esc(d.employee_name) + '</b></td><td class="mono"><a href="/app/additional-salary/' + encodeURIComponent(d.additional_salary) + '" target="_blank">' + esc(d.additional_salary) + "</a></td>"
                  + '<td class="mono" style="text-align:right">' + money(d.amount) + "</td></tr>";
              }).join("") + "</table>"
              + ((m.failed || []).length ? '<p class="sp-bad">Not closed: ' + m.failed.map(function (f) { return esc(f.employee_name) + " (" + esc(f.error) + ")"; }).join(", ") + "</p>" : ""));
            load();
          }).catch(function (e) { dialog("Not closed", esc(e.message)); load(); });
        });
    }

    // a photo opens in a popup on this page (an image, or a PDF in a viewer)
    function photo(a) {
      var url = a.getAttribute("data-photo"), pdf = /\.pdf($|\?)/i.test(url);
      dialog(a.getAttribute("data-ptitle"), (pdf ? '<iframe class="sp-pdf" src="' + esc(url) + '"></iframe>' : '<div class="sp-photo"><img src="' + esc(url) + '" alt="bill"></div>')
        + '<p class="sp-note"><a href="' + esc(url) + '" target="_blank">Open full size</a></p>', "Close", null, true);
    }

    root.addEventListener("click", function (ev) {
      var t = ev.target, o = t.closest("[data-open]"), ph = t.closest("[data-photo]");
      if (ph) { ev.preventDefault(); photo(ph); }
      else if (o) { var id = o.getAttribute("data-open"); if (open[id]) delete open[id]; else open[id] = 1; render(); }
      else if (t.closest("[data-reload]")) load();
      else if (t.closest("[data-close]")) close();
      else if (t === $("[data-modal]")) $("[data-modal]").hidden = true;
    });
    root.addEventListener("change", function (ev) {
      var t = ev.target;
      if (t.matches("[data-pick]")) { var id = t.getAttribute("data-pick"); if (t.checked) picked[id] = 1; else delete picked[id]; render(); }
      else if (t.matches("[data-all]")) { empRows().forEach(function (x) { if (x.sum.approved > 0) { if (t.checked) picked[x.e.employee] = 1; else delete picked[x.e.employee]; } }); render(); }
      else if (t.matches("[data-month]")) { if (t.value) { month = t.value; load(); } }
      else if (t.matches("[data-stage]")) { stage = t.value; render(); }
      else if (t.matches("[data-type]")) { type = t.value; render(); }
      else if (t.matches("[data-hq]")) { hq = t.value; render(); }
    });
    document.addEventListener("keydown", function (ev) { if (ev.key === "Escape") $("[data-modal]").hidden = true; });
    $("[data-q]").addEventListener("input", function (ev) { query = ev.target.value.trim().toLowerCase(); render(); });
    load();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
