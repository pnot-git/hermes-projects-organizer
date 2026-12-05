(() => {
  "use strict";
  const sdk = window.__HERMES_PLUGIN_SDK__;
  const registry = window.__HERMES_PLUGINS__;
  const { React, api, fetchJSON } = sdk;
  const { useState, useEffect } = React;
  const h = React.createElement;
  const base = window.__HERMES_BASE_PATH__ || "";
  const endpoint = (profile, id = "") => "/api/plugins/project-sessions/index" +
    (id ? "/" + encodeURIComponent(id) : "") + "?profile=" + encodeURIComponent(profile);
  const blank = () => ({ name: "", description: "", drive: "", sessions: [] });
  const btn = (label, onClick, disabled = false) => h("button", { type: "button", onClick, disabled }, label);
  const href = (route) => base.replace(/\/$/, "") + route;
  async function collectSessions(profile, isActive, publish) {
    const seen = new Map();
    try {
      for (let offset = 0; isActive(); offset += 100) {
        const r = await api.getSessions(100, offset, profile, "created");
        if (!isActive()) return;
        const batch = r.sessions || [];
        let added = 0;
        for (const s of batch) if (typeof s.id === "string" && !seen.has(s.id)) {seen.set(s.id,s); added++;}
        if (offset === 0 || offset % 1000 === 0) publish([...seen.values()]);
        if (batch.length < 100 || added === 0 || (Number.isFinite(r.total) && offset + batch.length >= r.total)) break;
      }
    } finally {
      if (isActive()) publish([...seen.values()]);
    }
  }
  function Manager({ profile }) {
    const [projects, setProjects] = useState([]);
    const [id, select] = useState("");
    const [form, setForm] = useState(blank);
    const [rows, setRows] = useState([]);
    const [page, setPage] = useState(0);
    const [loading, setLoading] = useState(true);
    const [dragId, setDragId] = useState("");
    const [query, setQuery] = useState("");
    const [failure, setFailure] = useState("");
    const [notice, setNotice] = useState("");
    const [saving, setSaving] = useState(false);
    function refresh() {
      return fetchJSON(endpoint(profile)).then(r => {setProjects(r.projects); return r.projects;});
    }
    function fail(error) { setFailure(error?.message || String(error)); }
    useEffect(() => {
      let active = true;
      fetchJSON(endpoint(profile)).then(r => { if (active) setProjects(r.projects); })
        .catch(e => { if (active) fail(e); });
      return () => { active = false; };
    }, [profile]);
    useEffect(() => {
      let active = true;
      collectSessions(profile, () => active, setRows)
        .catch(e => { if (active) fail(e); })
        .finally(() => { if (active) setLoading(false); });
      return () => { active = false; };
    }, [profile]);
    function choose(p) {
      select(p?.id || ""); setForm(p ? {name:p.name,description:p.description,drive:p.drive,sessions:p.sessions} : blank());
      setFailure(""); setNotice("");
    }
    function field(key, label, attrs, kind = "input") {
      return h("label", null, label, h(kind, {...attrs, value:form[key], onChange:e => setForm({...form,[key]:e.target.value})}));
    }
    async function save(e) {
      e.preventDefault();
      setFailure(""); setNotice(""); setSaving(true);
      try {
        const saved = await fetchJSON(endpoint(profile,id), {method:id ? "PUT" : "POST",
          headers:{"Content-Type":"application/json"},body:JSON.stringify(form)});
        const list = await refresh();
        choose(list.find(p => p.id === saved.id)); setNotice("Project saved.");
      } catch(e) { fail(e); } finally { setSaving(false); }
    }
    async function erase() {
      if (!window.confirm("Remove this project and its links? Your chats will stay in Hermes.")) return;
      setSaving(true); setFailure("");
      try { await fetchJSON(endpoint(profile,id), {method:"DELETE"}); await refresh(); choose(null); setNotice("Project removed. Chats were not changed."); }
      catch(e) { fail(e); } finally { setSaving(false); }
    }
    const visible = rows.filter(s => (s.title || s.id).toLowerCase().includes(query.toLowerCase()));
    async function dropOn(project, event) {
      event.preventDefault();
      const session = dragId;
      setDragId("");
      if (!session || saving || !rows.some(row => row.id === session)) return;
      setSaving(true); setFailure("");
      try {
        const updated = await fetchJSON(endpoint(profile,project.id).replace("?", "/link?"), {method:"POST",
          headers:{"Content-Type":"application/json"},body:JSON.stringify({session})});
        await refresh();
        if (project.id === id) setForm(f=>({...f,sessions:[...new Set([...f.sessions,...updated.sessions])]}));
        setNotice("Chat linked to "+project.name+".");
      } catch(e) { fail(e); } finally { setSaving(false); }
    }
    async function openChat(session) {
      try { await api.getSessionDetail(session); window.location.assign(href("/chat?resume=" + encodeURIComponent(session))); }
      catch { setFailure("This chat is not accessible in the active Hermes profile. Match the dashboard profile in the header, then try again."); }
    }
    function toggle(s) {
      setForm(f => ({...f, sessions: f.sessions.includes(s) ? f.sessions.filter(x => x !== s) : [...f.sessions,s]}));
    }
    return h("div",{className:"hps-layout"},
      h("nav",{className:"hps-card","aria-label":"Projects"},h("h2",null,"Projects"),
        h("button",{type:"button","aria-label":"New project",title:"New project",onClick:()=>choose(null),disabled:saving},"＋"),
        ...projects.map(p=>h("button",{key:p.id,type:"button",disabled:saving,"aria-current":id===p.id?"true":undefined,
          onClick:()=>choose(p),onDragOver:e=>{if (dragId && !saving) {e.preventDefault(); e.dataTransfer.dropEffect="link";}},
          onDrop:e=>dropOn(p,e)},p.name+" ("+p.sessions.length+")"))),
      h("section",{className:"hps-card"},
        h("h2",null,id ? "Edit project" : "New project"),
        failure && h("p",{role:"alert"},failure), notice && h("p",{role:"status"},notice),
        h("form",{onSubmit:save},
          h("fieldset",{disabled:saving},
            field("name","Project name",{required:true,maxLength:100}),
            field("description","Description",{maxLength:3000,rows:3},"textarea"),
            field("drive","Google Drive link (optional)",{type:"url",maxLength:2048}),
            id && projects.find(p=>p.id===id)?.drive && h("a",{href:projects.find(p=>p.id===id).drive,target:"_blank",rel:"noopener noreferrer"},"Open in Google Drive"),
            h("h3",null,"Linked sessions ("+form.sessions.length+")"),
            ...form.sessions.map(s=>h("div",{className:"hps-line",key:s},btn(rows.find(r=>r.id===s)?.title||s,()=>openChat(s)),btn("Unlink",()=>toggle(s)))),
            h("h3",null,"Saved sessions ("+rows.length+")"),
            h("p",{role:"status"}, loading ? "Loading saved sessions…" : "Drag a chat onto a project, or tick it and save."),
            h("input",{"aria-label":"Filter saved sessions",placeholder:"Filter all loaded titles",value:query,onChange:e=>{setQuery(e.target.value);setPage(0);}}),
            h("ul",null,...visible.slice(page*50,(page+1)*50).map(s=>h("li",{key:s.id,className:"hps-line",
              draggable:true,onDragStart:e=>{e.dataTransfer.setData("text/plain","Hermes session");e.dataTransfer.effectAllowed="link";setDragId(s.id);},onDragEnd:()=>setDragId("")},
              h("label",null,h("input",{type:"checkbox",checked:form.sessions.includes(s.id),onChange:()=>toggle(s.id)})," ",s.title||s.id)))),
            h("div",{className:"hps-line"},btn("Previous",()=>setPage(page-1),page===0),h("span",null,"Page "+(page+1)),btn("Next",()=>setPage(page+1),(page+1)*50>=visible.length)),
            h("div",{className:"hps-line"},h("button",{type:"submit"},saving?"Saving…":"Save project"),id && btn("Remove project",erase))))));
  }
  function ProjectsPage() {
    const params = new URLSearchParams(window.location.search);
    const [profile, setProfile] = useState(params.get("profile") || "");
    const [draft, setDraft] = useState(profile);
    function change(e) {e.preventDefault(); setProfile(draft.trim());}
    return h("main",{className:"hps"},
      h("form",{onSubmit:change,className:"hps-line"},
        h("label",null,"Hermes profile ",h("input",{value:draft,onChange:e=>setDraft(e.target.value),pattern:"[a-zA-Z0-9_.-]*",placeholder:"Dashboard’s own profile",maxLength:128})),
        h("button",{type:"submit"},"View profile")),
      h("p",null,"For a named profile, use its exact name here and select the same profile in the Hermes header before opening a chat."),
      h(Manager,{key:profile,profile}));
  }
  function Shortcut() {return h("a",{className:"hps-shortcut",href:href("/project-sessions")},"Project sessions");}
  function ChatProjects() {
    const [open, setOpen] = useState(false);
    useEffect(() => {
      if (!open) return;
      const escape = (event) => {if (event.key === "Escape") setOpen(false);};
      window.addEventListener("keydown", escape);
      return () => window.removeEventListener("keydown", escape);
    }, [open]);
    return h("div", {className:"hps hps-chat"}, h("button", {type:"button","aria-expanded":open,onClick:()=>setOpen(!open)},open?"Close projects":"Show projects"),
      open && h("aside", {className:"hps-drawer","aria-label":"Project sessions"},
        h("div",{className:"hps-line"},btn("Close projects",()=>setOpen(false)),h(Shortcut)),
        h(ProjectsPage)));
  }
  registry.register("project-sessions",ProjectsPage);
  registry.registerSlot("project-sessions","sidebar",Shortcut);
  registry.registerSlot("project-sessions","chat:top",ChatProjects);
})();
