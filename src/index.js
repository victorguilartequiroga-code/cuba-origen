import { DurableObject } from 'cloudflare:workers';

const WORLD_ID = 'cuba-origen-global-v1';
const json = (data, status=200) => new Response(JSON.stringify(data), {status, headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health') return json({ok:true, service:'CUBA ORIGEN', world:WORLD_ID, mode:'online-only'});
    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket required', {status:426});
      const id = env.WORLD.idFromName(WORLD_ID);
      return env.WORLD.get(id).fetch(request);
    }
    return env.ASSETS.fetch(request);
  }
};

export class WorldRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.env = env;
    this.players = new Map();
    this.vehicles = new Map();
    this.world = null;
    this.messageTimes = new Map();
  }
  async loadWorld() {
    if (!this.world) this.world = await this.ctx.storage.get('world') || {plots:{},businesses:{},buildings:{}};
    return this.world;
  }
  send(ws, event, data) { try { ws.send(JSON.stringify({event,data})); } catch (_) {} }
  broadcast(event, data, except=null) {
    for (const ws of this.ctx.getWebSockets()) if (ws !== except) this.send(ws,event,data);
  }
  async fetch(request) {
    const pair = new WebSocketPair();
    const client = pair[0], server = pair[1];
    this.ctx.acceptWebSocket(server);
    const requestedId = new URL(request.url).searchParams.get('pid') || '';
    const playerId = /^[a-f0-9-]{36}$/i.test(requestedId) ? requestedId : crypto.randomUUID();
    server.serializeAttachment({playerId, name:'Jugador', joined:false});
    this.send(server,'hello',{id:playerId});
    this.send(server,'connect',{});
    const snapshot = [...this.players.entries()].map(([id,p])=>({id,name:p.name,data:p.data}));
    this.send(server,'players:snapshot',snapshot);
    this.send(server,'world:snapshot',await this.loadWorld());
    return new Response(null,{status:101,webSocket:client});
  }
  async webSocketMessage(ws, raw) {
    // Límites básicos contra paquetes excesivos y abuso accidental.
    if (typeof raw !== 'string' || raw.length > 70000) {
      try { ws.close(1009, 'Mensaje demasiado grande'); } catch (_) {}
      return;
    }
    const now = Date.now();
    const attachment = ws.deserializeAttachment() || {};
    const clientKey = attachment.playerId || 'unknown';
    const recent = (this.messageTimes.get(clientKey) || []).filter(t => now - t < 1000);
    if (recent.length >= 35) {
      try { ws.close(1013, 'Demasiados mensajes'); } catch (_) {}
      return;
    }
    recent.push(now);
    this.messageTimes.set(clientKey, recent);
    let packet; try { packet=JSON.parse(raw); } catch (_) { return; }
    if (!packet || typeof packet !== 'object' || Array.isArray(packet)) return;
    const event=String(packet.event||'');
    const allowedEvents = new Set(['world:join','player:update','vehicle:update','profile:save','profile:load','world:load','world:patch','chat:send']);
    if (!allowedEvents.has(event)) return;
    const data=packet.data && typeof packet.data === 'object' && !Array.isArray(packet.data) ? packet.data : {};
    const a=ws.deserializeAttachment()||{}; const id=a.playerId;
    if (!id) return;
    if (event==='world:join') {
      a.name=String(data.name||'Jugador').replace(/[<>\u0000-\u001f]/g,'').slice(0,14)||'Jugador'; a.joined=true; ws.serializeAttachment(a);
      this.players.set(id,{id,name:a.name,data:{x:0,z:0,r:0,me:{name:a.name},municipality:String(data.municipality||'La Habana').slice(0,50),province:String(data.province||'La Habana').slice(0,50)}});
      this.broadcast('players:snapshot',[...this.players.values()]);
      return;
    }
    if (event==='player:update') {
      const old=this.players.get(id)||{id,name:a.name||'Jugador',data:{}};
      const p=data.p||{};
      const x=Number(p.x),z=Number(p.z),r=Number(p.r);
      if (![x,z,r].every(Number.isFinite)||Math.abs(x)>100000||Math.abs(z)>100000) return;
      old.data={x,z,r,me:{name:a.name||'Jugador',sex:p.me?.sex,skin:p.me?.skin,hair:p.me?.hair,shirt:p.me?.shirt,pants:p.me?.pants,style:p.me?.style}};
      this.players.set(id,old); this.broadcast('player:update',{id,name:old.name,data:old.data},ws); return;
    }
    if (event==='vehicle:update') {
      const v=data||{}; if (![Number(v.x),Number(v.z),Number(v.r)].every(Number.isFinite)) return;
      const vehicle={id:'vehicle-'+id,owner:id,model:String(v.model||'vehicle').slice(0,30),x:Number(v.x),z:Number(v.z),r:Number(v.r)};
      this.vehicles.set(vehicle.id,vehicle); this.broadcast('vehicle:update',vehicle,ws); return;
    }
    if (event==='profile:save') {
      // Prototype: persist only a limited set of game state fields. Economic actions still need server-authoritative validation.
      const allowed={};
      for (const k of ['e','f','h','s','cup','day','min','est','x','z','me','ledger','materials','plots','businesses','buildings','location','house','biz','contacts','born','phone']) {
        if (data[k] !== undefined) allowed[k] = data[k];
      }
      // Evita que un único perfil crezca sin límite y degrade el almacenamiento.
      const serialized = JSON.stringify(allowed);
      if (serialized.length > 60000) {
        this.send(ws,'server:error',{message:'El perfil es demasiado grande para guardarlo.'});
        return;
      }
      await this.ctx.storage.put('profile:'+id,allowed); return;
    }
    if (event==='profile:load') { const profile=await this.ctx.storage.get('profile:'+id); this.send(ws,'profile:data',profile||null); return; }
    if (event==='world:load') { this.send(ws,'world:snapshot',await this.loadWorld()); return; }
    if (event==='world:patch') {
      const w=await this.loadWorld();
      for (const k of ['plots','businesses','buildings']) {
        const patch = data[k];
        if (patch && typeof patch === 'object' && !Array.isArray(patch)) {
          const entries = Object.entries(patch).slice(0,100);
          const safePatch = {};
          for (const [key,value] of entries) {
            if (key.length > 80) continue;
            const encoded = JSON.stringify(value);
            if (encoded && encoded.length <= 4000) safePatch[key] = value;
          }
          w[k] = {...w[k], ...safePatch};
        }
      }
      if (JSON.stringify(w).length > 180000) {
        this.send(ws,'server:error',{message:'El estado compartido alcanzó el límite de tamaño.'});
        return;
      }
      await this.ctx.storage.put('world',w); this.world=w; this.broadcast('world:patch',w,ws); return;
    }
    if (event==='chat:send') { this.send(ws,'server:error',{message:'El chat mundial está desactivado en esta versión.'}); return; }
  }
  async webSocketClose(ws) {
    const a=ws.deserializeAttachment()||{}; const id=a.playerId;
    if (id) { this.players.delete(id); this.broadcast('player:left',id); this.broadcast('players:snapshot',[...this.players.values()]); }
  }
  async webSocketError(ws) { await this.webSocketClose(ws); }
}
