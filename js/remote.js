async function harmonyCall(path, body) {
  const url = (window.HARMONY_SUPABASE_URL || "").trim();
  const key = (window.HARMONY_SUPABASE_ANON || "").trim();
  if (!url || !key || !window.supabase) {
    const err = new Error(t("svc.need"));
    err.code = "offline";
    throw err;
  }
  if (!window.__harmonySb) {
    window.__harmonySb = window.supabase.createClient(url, key);
  }
  const action = path.replace(/^\/api\//, "").replace(/\//g, "_");
  const token = sessionStorage.getItem("th_token") || "";
  let data;
  let error;
  try {
    const res = action === "newteam"
      ? await window.__harmonySb.rpc("harmony_new_team")
      : await window.__harmonySb.rpc("harmony_call", {
          p_action: action,
          p_body: body || {},
          p_token: token,
        });
    data = res.data;
    error = res.error;
  } catch (e) {
    const err = new Error(t("offline"));
    err.code = "offline";
    throw err;
  }
  if (error) {
    const missing = action === "newteam" && /harmony_new_team|schema cache/i.test(error.message || "");
    if (missing) throw new Error(t("newteam.missing"));
    const err = new Error(t("reqfail"));
    err.code = "offline";
    throw err;
  }
  if (data && data.error) {
    const err = new Error(data.error);
    err.code = data.status || 400;
    throw err;
  }
  return data || {};
}
