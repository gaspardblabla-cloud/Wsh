// Swiftalk iMessage — JS UI v2 FIX (compact, no HTML templates)
const path = require('path');
const fs = require('fs');
const http = require('http');
const express = require('express');
const WebSocket = require('ws');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server, path: '/ws' });
const PORT = process.env.PORT || 3000;
const UPLOADS = path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOADS)) fs.mkdirSync(UPLOADS, { recursive: true });

// --- SQLite
const db = new sqlite3.Database(path.join(__dirname, 'swiftalk.db'));
db.serialize(()=>{
  db.run(`CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, pseudo TEXT UNIQUE, hash TEXT, photoUrl TEXT, createdAt INTEGER)`);
  db.run(`CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, type TEXT, name TEXT, members TEXT, createdAt INTEGER)`);
  db.run(`CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, roomId TEXT, authorId TEXT, authorPseudo TEXT, text TEXT, attachment TEXT, createdAt INTEGER)`);
  db.get("SELECT id FROM rooms WHERE id=?", ['general'], (err,row)=>{
    if(!row){ db.run("INSERT INTO rooms (id,type,name,members,createdAt) VALUES (?,?,?,?,?)",['general','room','Général','[]',Date.now()]); }
  });
});
function hash(s){ let h=0; for(let i=0;i<s.length;i++) h=(h*31 + s.charCodeAt(i))>>>0; return h.toString(16); }
function dmKey(a,b){ const [x,y]=[String(a).toLowerCase(), String(b).toLowerCase()].sort(); return 'dm:'+x+'__'+y; }
function toJSON(v){ try{return JSON.parse(v)}catch{return null} }

app.use(cors());
app.use(express.json({limit:'10mb'}));
app.use('/uploads', express.static(UPLOADS));

// --- Multer
const storage = multer.diskStorage({
  destination: (req,file,cb)=>cb(null, UPLOADS),
  filename: (req,file,cb)=> cb(null, Date.now() + '_' + (file.originalname||'file').replace(/[^a-zA-Z0-9_\-\.]/g,'_'))
});
const upload = multer({ storage });

// --- REST
app.post('/api/register', (req,res)=>{
  const { pseudo, password } = req.body||{};
  if(!pseudo || !password) return res.status(400).json({error:'pseudo+password required'});
  const id = uuidv4();
  db.run("INSERT INTO users (id,pseudo,hash,createdAt) VALUES (?,?,?,?)",[id,pseudo,hash(password),Date.now()], (err)=>{
    if(err) return res.status(409).json({error:'pseudo exists'});
    res.json({ok:true, user:{id,pseudo}});
  });
});
app.post('/api/login',(req,res)=>{
  const {pseudo,password} = req.body||{};
  db.get("SELECT * FROM users WHERE pseudo=?",[pseudo],(err,row)=>{
    if(!row || row.hash!==hash(password||'')) return res.status(401).json({error:'invalid'});
    res.json({ok:true,user:{id:row.id,pseudo:row.pseudo,photoUrl:row.photoUrl}});
  });
});
app.get('/api/users/search', (req,res)=>{
  const q = String(req.query.q||'').toLowerCase();
  db.all("SELECT id,pseudo,photoUrl FROM users WHERE lower(pseudo) LIKE ?", ['%'+q+'%'], (err,rows)=>{
    if (err) return res.status(500).json({error:'db error'});
    res.json({ users: rows||[] });
  });
});
app.post('/api/upload', upload.single('file'), (req,res)=>{
  if(!req.file) return res.status(400).json({error:'no file'});
  res.json({ok:true,url:'/uploads/'+req.file.filename,mime:req.file.mimetype});
});

// --- Shell with JS UI only
app.get('/', (req,res)=>{
  res.type('html').send('<!DOCTYPE html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1, viewport-fit=cover\"><title>Swiftalk</title></head><body><div id=\"root\"></div><script src=\"/app.js\"></script></body></html>');
});

// --- UI served as JavaScript
app.get('/app.js', (req,res)=>{
  const js = [
    '(function(){',
    'var style=document.createElement(\"style\");',
    'style.textContent = \"body{margin:0;background:#0b1025;color:#eaf0ff;font:15px -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif}#app{display:flex;height:100vh;overflow:hidden}.sidebar{width:320px;max-width:80vw;background:#0f1634;border-right:1px solid rgba(255,255,255,.08);transform:translateX(-101%);transition:transform .18s}.sidebar.open{transform:translateX(0)}.overlay{display:none;position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:5}.overlay.show{display:block}.sbhead{display:flex;gap:8px;align-items:center;padding:12px 14px;border-bottom:1px solid rgba(255,255,255,.08)}.tabs{display:flex;gap:6px}.tab{padding:6px 10px;border:1px solid rgba(255,255,255,.12);border-radius:10px;background:rgba(255,255,255,.06);cursor:pointer}.tab.active{outline:2px solid #3b82f6}.list{list-style:none;margin:0;padding:0;overflow:auto}.item{position:relative;display:flex;gap:10px;align-items:center;padding:12px;border-top:1px solid rgba(255,255,255,.08);cursor:pointer}.dot{position:absolute;right:10px;top:50%;width:8px;height:8px;border-radius:50%;background:#ff4d4f;display:none}.chat{flex:1;display:flex;flex-direction:column}.topbar{display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-bottom:1px solid rgba(255,255,255,.08)}.burger{border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.06);color:#eaf0ff;border-radius:8px;padding:6px 10px;position:relative}.burger .notif{display:none;position:absolute;top:2px;right:2px;width:8px;height:8px;background:#ff4d4f;border-radius:50%}.messages{flex:1;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:10px}.msg{max-width:72%;padding:10px 12px;border-radius:16px;background:#182042}.msg.me{align-self:flex-end;background:#0d382a}.composer{display:flex;gap:8px;align-items:center;padding:10px;border-top:1px solid rgba(255,255,255,.08);background:#0f1634}#textInput{flex:1;padding:10px 12px;border-radius:18px;border:1px solid rgba(255,255,255,.12);background:transparent;color:#eaf0ff}.ghost{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:8px 10px;color:#eaf0ff}.primary{background:#3b82f6;border:none;border-radius:10px;padding:8px 12px;color:white}\";',
    'document.head.appendChild(style);',
    'var root=document.getElementById(\"root\"); var app=document.createElement(\"div\"); app.id=\"app\"; root.appendChild(app);',
    '// Sidebar/menu',
    'var overlay=document.createElement(\"div\"); overlay.className=\"overlay\"; app.appendChild(overlay);',
    'var sidebar=document.createElement(\"aside\"); sidebar.className=\"sidebar\"; app.appendChild(sidebar);',
    'var sbhead=document.createElement(\"div\"); sbhead.className=\"sbhead\"; sidebar.appendChild(sbhead);',
    'var brand=document.createElement(\"div\"); brand.textContent=\"Swiftalk\"; brand.style.fontWeight=\"900\"; sbhead.appendChild(brand);',
    'function mkTab(id,txt){var b=document.createElement(\"button\"); b.className=\"tab\"; b.id=id; b.textContent=txt; return b;}',
    'var tabRooms=mkTab(\"tabRooms\",\"Salons\"), tabDMs=mkTab(\"tabDMs\",\"DMs\"); sbhead.appendChild(tabRooms); sbhead.appendChild(tabDMs);',
    'function sect(t){var d=document.createElement(\"div\"); d.textContent=t; d.style.cssText=\"padding:8px 12px;opacity:.7;font-size:12px;text-transform:uppercase\"; return d;}',
    'var listRooms=document.createElement(\"ul\"); listRooms.className=\"list\"; var listDMs=document.createElement(\"ul\"); listDMs.className=\"list\"; sidebar.appendChild(sect(\"Liste\")); sidebar.appendChild(listRooms); sidebar.appendChild(listDMs);',
    'function mkBtn(txt){var b=document.createElement(\"button\"); b.className=\"ghost\"; b.textContent=txt; b.style.width=\"calc(100% - 20px)\"; b.style.margin=\"10px\"; return b;}',
    'var btnNewRoom=mkBtn(\"Nouveau salon\"), btnNewDM=mkBtn(\"Nouveau DM\"), btnTheme=mkBtn(\"Clair/Sombre\"), btnLogout=mkBtn(\"Déconnexion\"); sidebar.appendChild(btnNewRoom); sidebar.appendChild(btnNewDM); sidebar.appendChild(btnTheme); sidebar.appendChild(btnLogout);',
    '// Chat area',
    'var chat=document.createElement(\"main\"); chat.className=\"chat\"; app.appendChild(chat);',
    'var top=document.createElement(\"div\"); top.className=\"topbar\"; chat.appendChild(top);',
    'var burger=document.createElement(\"button\"); burger.className=\"burger\"; burger.innerHTML=\"☰<span class=\\\"notif\\\" id=\\\"burgerDot\\\"></span>\"; top.appendChild(burger);',
    'var title=document.createElement(\"div\"); title.id=\"chatTitle\"; title.textContent=\"—\"; top.appendChild(title);',
    'var btnSettings=document.createElement(\"button\"); btnSettings.className=\"ghost\"; btnSettings.textContent=\"Réglages\"; top.appendChild(btnSettings);',
    'var messages=document.createElement(\"section\"); messages.className=\"messages\"; messages.id=\"messages\"; chat.appendChild(messages);',
    'var comp=document.createElement(\"footer\"); comp.className=\"composer\"; chat.appendChild(comp);',
    'var filePicker=document.createElement(\"input\"); filePicker.type=\"file\"; filePicker.accept=\"image/*,video/*,audio/*\"; filePicker.id=\"filePicker\"; filePicker.style.display=\"none\"; comp.appendChild(filePicker);',
    'var cameraPicker=document.createElement(\"input\"); cameraPicker.type=\"file\"; cameraPicker.accept=\"image/*,video/*\"; cameraPicker.setAttribute(\"capture\",\"environment\"); cameraPicker.id=\"cameraPicker\"; cameraPicker.style.display=\"none\"; comp.appendChild(cameraPicker);',
    'function btn(id,txt,cls){var b=document.createElement(\"button\"); b.id=id; b.className=cls||\"ghost\"; b.textContent=txt; return b;}',
    'var attachBtn=btn(\"attachBtn\",\"＋\"), cameraBtn=btn(\"cameraBtn\",\"📷\"), micBtn=btn(\"micBtn\",\"🎤\"), sendBtn=btn(\"sendBtn\",\"Envoyer\",\"primary\");',
    'var textInput=document.createElement(\"input\"); textInput.id=\"textInput\"; textInput.placeholder=\"Message…\"; textInput.style.flex=\"1\";',
    'comp.appendChild(attachBtn); comp.appendChild(cameraBtn); comp.appendChild(micBtn); comp.appendChild(textInput); comp.appendChild(sendBtn);',
    '// Settings modal (phone mode)',
    'var modal=document.createElement(\"div\"); modal.style.cssText=\"position:fixed;inset:0;background:rgba(0,0,0,.45);display:none;align-items:center;justify-content:center;z-index:7\";',
    'var card=document.createElement(\"div\"); card.style.cssText=\"width:min(480px,92vw);background:#0f1634;border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:14px;color:#eaf0ff\";',
    'var h=document.createElement(\"div\"); h.style.cssText=\"display:flex;justify-content:space-between;align-items:center;font-weight:900;margin-bottom:8px\"; h.textContent=\"Réglages\";',
    'var close=document.createElement(\"button\"); close.className=\"ghost\"; close.textContent=\"Fermer\"; h.appendChild(close);',
    'var lab=document.createElement(\"label\"); lab.style.display=\"block\"; var phone=document.createElement(\"input\"); phone.type=\"checkbox\"; lab.appendChild(phone); lab.appendChild(document.createTextNode(\" Mode spécial téléphone\"));',
    'card.appendChild(h); card.appendChild(lab); modal.appendChild(card); document.body.appendChild(modal);',
    'btnSettings.onclick=function(){ modal.style.display=\"flex\"; phone.checked=document.body.classList.contains(\"phone\"); };',
    'close.onclick=function(){ modal.style.display=\"none\"; }; phone.onchange=function(){ if(phone.checked) document.body.classList.add(\"phone\"); else document.body.classList.remove(\"phone\"); };',
    '// State & helpers',
    'var user=null, ws=null, threads=[], current=null, unread={}, theme=(localStorage.getItem(\"swiftalk.theme\")||\"dark\");',
    'if(theme===\"light\") document.body.style.background=\"#f7f9ff\";',
    'function label(t){ return t.type===\"dm\" ? (t.members||[]).filter(x=>x!==user?.pseudo)[0]||\"—\" : (t.name||\"Salon\"); }',
    'function renderItem(t){ var li=document.createElement(\"li\"); li.className=\"item\"; li.innerHTML = \"<div style=\\\"width:36px;height:36px;border-radius:10px;background:rgba(255,255,255,.06);display:grid;place-items:center;font-weight:800\\\">\"+(label(t)[0]||\"#\").toUpperCase()+\"</div><div><div style=\\\"font-weight:800\\\">\"+label(t)+\"</div><div style=\\\"opacity:.7;font-size:12px\\\">\"+t.type.toUpperCase()+\"</div></div>\"; var dot=document.createElement(\"span\"); dot.className=\"dot\"; dot.style.display=((unread[t.id]||0)>0)?\"block\":\"none\"; li.appendChild(dot); li.onclick=function(){ joinThread(t.id); closeMenu(); }; return li; }',
    'function renderLists(){ listRooms.innerHTML=\"\"; listDMs.innerHTML=\"\"; threads.filter(t=>t.type===\"room\").forEach(t=>listRooms.appendChild(renderItem(t))); threads.filter(t=>t.type===\"dm\").forEach(t=>listDMs.appendChild(renderItem(t))); }',
    'function openMenu(){ sidebar.classList.add(\"open\"); overlay.classList.add(\"show\"); renderLists(); }',
    'function closeMenu(){ sidebar.classList.remove(\"open\"); overlay.classList.remove(\"show\"); var any=Object.values(unread).some(v=>v>0); var d=document.getElementById(\"burgerDot\"); if(d) d.style.display=any?\"block\":\"none\"; }',
    'tabRooms.onclick=function(){ listRooms.style.display=\"block\"; listDMs.style.display=\"none\"; tabRooms.classList.add(\"active\"); tabDMs.classList.remove(\"active\"); };',
    'tabDMs.onclick=function(){ listRooms.style.display=\"none\"; listDMs.style.display=\"block\"; tabDMs.classList.add(\"active\"); tabRooms.classList.remove(\"active\"); };',
    'tabRooms.click();',
    'burger.onclick=function(){ if(sidebar.classList.contains(\"open\")) closeMenu(); else openMenu(); }; overlay.onclick=closeMenu;',
    'btnTheme.onclick=function(){ if(theme===\"light\"){ theme=\"dark\"; document.body.style.background=\"#0b1025\"; } else { theme=\"light\"; document.body.style.background=\"#f7f9ff\"; } localStorage.setItem(\"swiftalk.theme\",theme); };',
    'btnLogout.onclick=function(){ location.reload(); };',
    'btnNewRoom.onclick=function(){ var name=prompt(\"Nom du salon ?\"); if(!name) return; ws && ws.send(JSON.stringify({type:\"CREATE_ROOM\", name:name})); };',
    'btnNewDM.onclick=function(){ var other=prompt(\"DM avec quel pseudo ?\"); if(!other) return; ws && ws.send(JSON.stringify({type:\"ENSURE_DM\", other:other})); };',
    'function renderMessage(m){ var me=(user && m.authorId===user.id); var d=document.createElement(\"div\"); d.className=\"msg\"+(me?\" me\":\"\"); d.innerHTML = \"<div style=\\\"opacity:.7;font-weight:800\\\">\"+m.authorPseudo+\"</div>\" + (m.text?\"<div>\"+m.text+\"</div>\":\"\") + (m.attachment?mediaHTML(m.attachment):\"\") + \"<div style=\\\"opacity:.7;font-size:12px;margin-top:6px\\\">\"+new Date(m.createdAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})+\"</div>\"; messages.appendChild(d); messages.scrollTop=messages.scrollHeight; }',
    'function mediaHTML(att){ var m=att.mime||\"\"; if(m.indexOf(\"image/\")==0) return \"<div style=\\\"margin-top:6px\\\"><img src=\\\"\"+att.url+\"\\\" style=\\\"max-width:100%\\\"></div>\"; if(m.indexOf(\"video/\")==0) return \"<div style=\\\"margin-top:6px\\\"><video controls src=\\\"\"+att.url+\"\\\" style=\\\"width:100%\\\"></video></div>\"; if(m.indexOf(\"audio/\")==0) return \"<div style=\\\"margin-top:6px\\\"><audio controls src=\\\"\"+att.url+\"\\\" style=\\\"width:100%\\\"></audio></div>\"; return \"<a href=\\\"\"+att.url+\"\\\" target=\\\"_blank\\\">Fichier</a>\"; }',
    'function connectWS(){ ws=new WebSocket((location.protocol===\"https:\"?\"wss://\":\"ws://\")+location.host+\"/ws\"); ws.onopen=function(){ ws.send(JSON.stringify({type:\"AUTH\", token:user.id, pseudo:user.pseudo})); }; ws.onmessage=function(e){ var msg=JSON.parse(e.data); if(msg.type===\"AUTH_OK\"){ threads=msg.threads||[]; renderLists(); if(!current && threads[0]) joinThread(threads[0].id); } if(msg.type===\"THREADS\"){ threads=msg.threads||[]; renderLists(); } if(msg.type===\"JOIN_OK\"){ title.textContent=(msg.thread.type===\"dm\"?\"DM • \":\"\")+(msg.thread.name||label(msg.thread)); messages.innerHTML=\"\"; (msg.history||[]).forEach(renderMessage); unread[msg.thread.id]=0; closeMenu(); } if(msg.type===\"MESSAGE\"){ if(current!==msg.message.roomId){ unread[msg.message.roomId]=(unread[msg.message.roomId]||0)+1; } else { renderMessage(msg.message); } } }; ws.onclose=function(){ setTimeout(connectWS,1200); }; }',
    'function joinThread(id){ current=id; ws && ws.send(JSON.stringify({type:\"JOIN\", threadId:id})); }',
    'async function uploadFile(f){ var fd=new FormData(); fd.append(\"file\",f); var r = await fetch(\"/api/upload\",{method:\"POST\", body:fd}).then(r=>r.json()); return r.ok?{url:r.url,mime:r.mime}:null; }',
    'sendBtn.onclick = async function(){ var text=textInput.value.trim(); var att=null; if(filePicker.files[0]){ var up=await uploadFile(filePicker.files[0]); if(up) att=up; filePicker.value=\"\"; } if(cameraPicker.files[0]){ var up2=await uploadFile(cameraPicker.files[0]); if(up2) att=up2; cameraPicker.value=\"\"; } if(!text && !att) return; ws && ws.send(JSON.stringify({type:\"MESSAGE\", threadId: current, text:text, attachment:att})); textInput.value=\"\"; };',
    'attachBtn.onclick=function(){ filePicker.click(); }; cameraBtn.onclick=function(){ cameraPicker.click(); };',
    'var recording=false, mediaRecorder=null, chunks=[];',
    'micBtn.onclick = async function(){ try{ if(!recording){ var stream=await navigator.mediaDevices.getUserMedia({audio:true}); mediaRecorder=new MediaRecorder(stream); chunks=[]; mediaRecorder.ondataavailable=function(e){ if(e.data.size) chunks.push(e.data); }; mediaRecorder.onstop=async function(){ var blob=new Blob(chunks,{type:\"audio/webm\"}); var file=new File([blob],\"vocal.webm\",{type:\"audio/webm\"}); var up=await uploadFile(file); if(up) ws && ws.send(JSON.stringify({type:\"MESSAGE\", threadId: current, text:\"\", attachment:up})); }; mediaRecorder.start(); recording=true; micBtn.textContent=\"⏺️…\"; } else { mediaRecorder.stop(); recording=false; micBtn.textContent=\"🎤\"; } }catch(e){ alert(\"Micro non accessible: \"+e.message); } };',
    '// Auth (prompts minimalistes)',
    'async function auth(){ var login = confirm(\"OK = Connexion, Annuler = Création\"); var pseudo = prompt(\"Pseudo ?\"); if(!pseudo) return auth(); var pass = prompt(\"Mot de passe ?\"); if(!pass) return auth(); if(login){ var r = await fetch(\"/api/login\",{method:\"POST\",headers:{\"Content-Type\":\"application/json\"},body:JSON.stringify({pseudo:pseudo,password:pass})}).then(r=>r.json()); if(r.ok){ user=r.user; connectWS(); } else { alert(r.error||\"Erreur\"); auth(); } } else { var r2 = await fetch(\"/api/register\",{method:\"POST\",headers:{\"Content-Type\":\"application/json\"},body:JSON.stringify({pseudo:pseudo,password:pass})}).then(r=>r.json()); if(r2.ok){ alert(\"Compte créé, connecte-toi.\"); auth(); } else { alert(r2.error||\"Erreur\"); auth(); } } }',
    'burger.onclick=function(){ if(sidebar.classList.contains(\"open\")) closeMenu(); else openMenu(); }; overlay.onclick=closeMenu;',
    'auth();',
    '})();'
  ].join('\n');
  res.type('application/javascript').send(js);
});

// --- WebSocket layer
const clients = new Map();
function send(ws,obj){ try{ ws.send(JSON.stringify(obj)) }catch{} }
function broadcastToThread(threadId, payload){
  for (const [sock,st] of clients.entries()){
    if (st.threadId===threadId && sock.readyState===1) send(sock,payload);
  }
}
wss.on('connection', (ws)=>{
  clients.set(ws, { userId:null, pseudo:null, threadId:null });
  ws.on('message', (raw)=>{
    let msg; try{ msg=JSON.parse(raw) }catch{ return }
    const st = clients.get(ws);
    if (msg.type==='AUTH'){
      db.get("SELECT * FROM users WHERE id=? AND pseudo=?", [msg.token, msg.pseudo], (err,u)=>{
        if (!u) return send(ws, { type:'AUTH_NOK' });
        st.userId=u.id; st.pseudo=u.pseudo; clients.set(ws,st);
        db.all("SELECT * FROM rooms WHERE type='room' UNION SELECT * FROM rooms WHERE type='dm' AND instr(lower(members), lower(?))>0",
          [st.pseudo], (err2,rows)=>{
            const threads = (rows||[]).map(r=>({ id:r.id, type:r.type, name:r.name, members: toJSON(r.members)||[] }));
            send(ws, { type:'AUTH_OK', threads });
          });
      });
      return;
    }
    if (!st.userId) return send(ws,{type:'ERROR', error:'unauthenticated'});
    if (msg.type==='ENSURE_DM'){
      const other = String(msg.other||'').trim();
      db.get("SELECT * FROM users WHERE lower(pseudo)=lower(?)",[other.toLowerCase()], (err,u)=>{
        if (!u) return send(ws,{type:'ERROR', error:'user not found'});
        const id = dmKey(st.pseudo, u.pseudo);
        db.get("SELECT * FROM rooms WHERE id=?", [id], (e,row)=>{
          if (!row){
            const members = JSON.stringify([st.pseudo,u.pseudo]);
            db.run("INSERT INTO rooms (id,type,name,members,createdAt) VALUES (?,?,?,?,?)",
              [id,'dm','DM',members,Date.now()], ()=>{});
          }
          db.all("SELECT * FROM rooms WHERE type='room' UNION SELECT * FROM rooms WHERE type='dm' AND instr(lower(members), lower(?))>0",
            [st.pseudo], (err2,rows)=>{
              const threads = (rows||[]).map(r=>({ id:r.id, type:r.type, name:r.name, members: toJSON(r.members)||[] }));
              send(ws,{type:'THREADS', threads});
            });
        });
      });
      return;
    }
    if (msg.type==='CREATE_ROOM'){
      const id = uuidv4();
      const name = String(msg.name||'').trim();
      if (!name) return;
      db.run("INSERT INTO rooms (id,type,name,members,createdAt) VALUES (?,?,?,?,?)", [id,'room',name,'[]',Date.now()], (err)=>{
        db.all("SELECT * FROM rooms WHERE type='room' UNION SELECT * FROM rooms WHERE type='dm' AND instr(lower(members), lower(?))>0",
          [st.pseudo], (err2,rows)=>{
            const threads = (rows||[]).map(r=>({ id:r.id, type:r.type, name:r.name, members: toJSON(r.members)||[] }));
            send(ws,{type:'THREADS', threads});
          });
      });
      return;
    }
    if (msg.type==='JOIN'){
      const roomId = msg.threadId;
      db.get("SELECT * FROM rooms WHERE id=?", [roomId], (err,t)=>{
        if (!t) return send(ws,{type:'ERROR', error:'thread not found'});
        st.threadId = t.id; clients.set(ws,st);
        db.all("SELECT * FROM messages WHERE roomId=? ORDER BY createdAt ASC", [t.id], (err2,rows)=>{
          const history = (rows||[]).slice(-200).map(r=>({ id:r.id, roomId:r.roomId, authorId:r.authorId, authorPseudo:r.authorPseudo, text:r.text, attachment: toJSON(r.attachment), createdAt:r.createdAt }));
          let threadObj = { id:t.id, type:t.type, name:t.name, members: toJSON(t.members)||[] };
          send(ws,{type:'JOIN_OK', thread: threadObj, history});
        });
      });
      return;
    }
    if (msg.type==='MESSAGE' && st.threadId){
      const text = String(msg.text||'').trim();
      const attachment = msg.attachment ? JSON.stringify(msg.attachment) : null;
      if (!text && !attachment) return;
      const m = { id: uuidv4(), roomId: st.threadId, authorId: st.userId, authorPseudo: st.pseudo, text, attachment, createdAt: Date.now() };
      db.run("INSERT INTO messages (id,roomId,authorId,authorPseudo,text,attachment,createdAt) VALUES (?,?,?,?,?,?,?)",
        [m.id,m.roomId,m.authorId,m.authorPseudo,m.text,m.attachment,m.createdAt], (err)=>{
          const out = { ...m, attachment: JSON.parse(attachment||'null') };
          broadcastToThread(st.threadId, { type:'MESSAGE', message: out });
        });
      return;
    }
  });
  ws.on('close', ()=> clients.delete(ws));
});

server.listen(PORT, ()=> console.log('Swiftalk iMessage JS UI v2 FIX running on http://localhost:'+PORT));
