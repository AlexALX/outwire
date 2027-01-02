import{t as e}from"./rolldown-runtime-Bl3UH0_7.js";import{a as t,c as n,i as r,o as i,s as a,t as o}from"./wire_api-CdkdFWkF.js";import{D as s,E as c,O as l,_ as u,b as d,f,h as p,k as m,n as h,o as g,p as ee,v as _,w as v,x as te,y as ne}from"./players-5jOsY7i1.js";import{T as re,v as ie,x as ae}from"./wirelib-DvcGj3kA.js";import{t as oe}from"./data_files-BBX4jKLG.js";import{a as se,c as ce,f as y,g as b,h as le,i as x,l as ue,m as S,n as C,r as w,s as de,t as T}from"./classPrivateMethodInitSpec-DKN3QWW-.js";import{B as et,E as tt,F as nt,I as rt,L as it,N as ot,O as st,P as ct,S as lt,T as ut,U as dt,i as en,k as tn,l as nn,s as rn,u as E,x as an,z as on}from"./spawned-SYGS8t7a.js";import{n as D,t as sn}from"./byte_text-y9CXVzI7.js";import{i as O,n as k,r as A,t as j}from"./classPrivateFieldGet2-BvKIeEfJ.js";import{a as cn,i as M,o as N,r as ln,s as un,t as dn}from"./renderer-DL8BqlcX.js";import{n as er,t as tr}from"./lzma-C2-uTdkx.js";var count=(e,t,n=0)=>Object.fromEntries(t.split(` `).map((t,r)=>[t,e+t,n+r]).filter(([e])=>e!==`-`).map(([,e,t])=>[e,t])),flags=(e,t,n=0)=>Object.fromEntries(Object.entries(count(e,t,n)).map(([e,t])=>[e,2**t])),nr={...count(`TYPE_`,`NONE NIL BOOL LIGHTUSERDATA NUMBER STRING TABLE FUNCTION USERDATA THREAD ENTITY VECTOR ANGLE PHYSOBJ SAVE RESTORE`,-1),...count(`TYPE_`,`DAMAGEINFO EFFECTDATA MOVEDATA RECIPIENTFILTER USERCMD SCRIPTEDVEHICLE MATERIAL PANEL PARTICLE PARTICLEEMITTER TEXTURE`,15),...count(`TYPE_`,`USERMSG CONVAR IMESH MATRIX SOUND PIXELVISHANDLE DLIGHT VIDEO FILE LOCOMOTION PATH NAVAREA SOUNDHANDLE NAVLADDER`,26),...count(`TYPE_`,`PARTICLESYSTEM PROJECTEDTEXTURE PHYSCOLLIDE SURFACEINFO`,40),TYPE_COLOR:255},rr={CONTENTS_EMPTY:0,...flags(`CONTENTS_`,`SOLID WINDOW AUX GRATE SLIME WATER BLOCKLOS OPAQUE TESTFOGVOLUME TEAM4 TEAM3 TEAM1 TEAM2 IGNORE_NODRAW_OPAQUE`),...flags(`CONTENTS_`,`MOVEABLE AREAPORTAL PLAYERCLIP MONSTERCLIP CURRENT_0 CURRENT_90 CURRENT_180 CURRENT_270 CURRENT_UP CURRENT_DOWN`,14),...flags(`CONTENTS_`,`ORIGIN MONSTER DEBRIS DETAIL TRANSLUCENT LADDER HITBOX`,24)},mask=e=>e.split(` `).reduce((e,t)=>e+rr[`CONTENTS_${t}`],0),ir={MASK_ALL:0xffffffff,MASK_SOLID:mask(`SOLID MOVEABLE WINDOW MONSTER GRATE`),MASK_PLAYERSOLID:mask(`SOLID MOVEABLE PLAYERCLIP WINDOW MONSTER GRATE`),MASK_NPCSOLID:mask(`SOLID MOVEABLE MONSTERCLIP WINDOW MONSTER GRATE`),MASK_WATER:mask(`WATER MOVEABLE SLIME`),MASK_OPAQUE:mask(`SOLID MOVEABLE OPAQUE`),MASK_OPAQUE_AND_NPCS:mask(`SOLID MOVEABLE OPAQUE MONSTER`),MASK_BLOCKLOS:mask(`SOLID MOVEABLE BLOCKLOS`),MASK_BLOCKLOS_AND_NPCS:mask(`SOLID MOVEABLE BLOCKLOS MONSTER`),MASK_VISIBLE:mask(`SOLID MOVEABLE OPAQUE IGNORE_NODRAW_OPAQUE`),MASK_VISIBLE_AND_NPCS:mask(`SOLID MOVEABLE OPAQUE MONSTER IGNORE_NODRAW_OPAQUE`),MASK_SHOT:mask(`SOLID MOVEABLE MONSTER WINDOW DEBRIS HITBOX`),MASK_SHOT_HULL:mask(`SOLID MOVEABLE MONSTER WINDOW DEBRIS GRATE`),MASK_SHOT_PORTAL:mask(`SOLID MOVEABLE WINDOW MONSTER`),MASK_SOLID_BRUSHONLY:mask(`SOLID MOVEABLE WINDOW GRATE`),MASK_PLAYERSOLID_BRUSHONLY:mask(`SOLID MOVEABLE WINDOW PLAYERCLIP GRATE`),MASK_NPCSOLID_BRUSHONLY:mask(`SOLID MOVEABLE WINDOW MONSTERCLIP GRATE`),MASK_NPCWORLDSTATIC:mask(`SOLID WINDOW MONSTERCLIP GRATE`),MASK_SPLITAREAPORTAL:mask(`WATER SLIME`),MASK_CURRENT:mask(`CURRENT_0 CURRENT_90 CURRENT_180 CURRENT_270 CURRENT_UP CURRENT_DOWN`),MASK_DEADSOLID:mask(`SOLID PLAYERCLIP WINDOW GRATE`)},ar={...count(`BLEND_`,`ZERO ONE DST_COLOR ONE_MINUS_DST_COLOR SRC_ALPHA ONE_MINUS_SRC_ALPHA DST_ALPHA ONE_MINUS_DST_ALPHA SRC_ALPHA_SATURATE SRC_COLOR`),BLEND_ONE_MINUS_SRC_COLOR:10,...count(`BLENDFUNC_`,`ADD SUBTRACT REVERSE_SUBTRACT MIN MAX`),...count(`STENCIL_`,`NEVER LESS EQUAL LESSEQUAL GREATER NOTEQUAL GREATEREQUAL ALWAYS`,1),...count(`STENCIL_`,`KEEP ZERO REPLACE INCRSAT DECRSAT INVERT INCR DECR`,1),...count(`MATERIAL_`,`POINTS LINES TRIANGLES TRIANGLE_STRIP LINE_STRIP LINE_LOOP POLYGON QUADS`),...count(`STENCILOPERATION_`,`KEEP ZERO REPLACE INCRSAT DECRSAT INVERT INCR DECR`,1),...count(`STENCILCOMPARISONFUNCTION_`,`NEVER LESS EQUAL LESSEQUAL GREATER NOTEQUAL GREATEREQUAL ALWAYS`,1),...count(`MATERIAL_CULLMODE_`,`CCW CW`),...count(`MATERIAL_FOG_`,`NONE LINEAR LINEAR_BELOW_FOG_Z`),...count(`RENDERMODE_`,`NORMAL TRANSCOLOR TRANSTEXTURE GLOW TRANSALPHA TRANSADD ENVIROMENTAL TRANSADDFRAMEBLEND TRANSALPHADD WORLDGLOW NONE`),...count(`RENDERGROUP_`,`STATIC_HUGE OPAQUE_HUGE - - - - STATIC OPAQUE TRANSLUCENT BOTH VIEWMODEL VIEWMODEL_TRANSLUCENT OPAQUE_BRUSH OTHER`),...count(`kRenderFx`,`None PulseSlow PulseFast PulseSlowWide PulseFastWide FadeSlow FadeFast SolidSlow SolidFast StrobeSlow StrobeFast StrobeFaster`),...count(`kRenderFx`,`FlickerSlow FlickerFast NoDissipation Distort Hologram Explode GlowShell ClampMinScale EnvRain EnvSnow Spotlight Ragdoll`,12),kRenderFxPulseFastWider:24,...count(`TEXT_ALIGN_`,`LEFT CENTER RIGHT TOP BOTTOM`),TEXFILTER:count(``,`NONE POINT LINEAR ANISOTROPIC`)},or={...ie,...ae,...flags(`FSOLID_`,`CUSTOMRAYTEST CUSTOMBOXTEST NOT_SOLID TRIGGER NOT_STANDABLE VOLUME_CONTENTS FORCE_WORLD_ALIGNED USE_TRIGGER_BOUNDS`),...flags(`FSOLID_`,`ROOT_PARENT_ALIGNED TRIGGER_TOUCH_DEBRIS`,8),...count(`MOVETYPE_`,`NONE ISOMETRIC WALK STEP FLY FLYGRAVITY VPHYSICS PUSH NOCLIP LADDER OBSERVER CUSTOM`),...flags(`EF_`,`BONEMERGE BRIGHTLIGHT DIMLIGHT NOINTERP NOSHADOW NODRAW NORECEIVESHADOW BONEMERGE_FASTCULL ITEM_BLINK PARENT_ANIMATES FOLLOWBONE`),EFL_FORCE_CHECK_TRANSMIT:128,TRANSMIT_ALWAYS:0,...count(``,`CONTINUOUS_USE ONOFF_USE DIRECTIONAL_USE SIMPLE_USE`),...count(`USE_`,`OFF ON SET TOGGLE`),...flags(`FVPHYSICS_`,`DMG_SLICE CONSTRAINT_STATIC PLAYER_HELD PART_OF_RAGDOLL MULTIOBJECT_ENTITY HEAVY_OBJECT PENETRATING NO_PLAYER_PICKUP`),...flags(`FVPHYSICS_`,`WAS_THROWN DMG_DISSOLVE NO_IMPACT_DMG NO_NPC_IMPACT_DMG - - - NO_SELF_COLLISIONS`,8),...count(`SIM_`,`NOTHING LOCAL_ACCELERATION LOCAL_FORCE GLOBAL_ACCELERATION GLOBAL_FORCE`),...count(`PATTACH_`,`ABSORIGIN ABSORIGIN_FOLLOW CUSTOMORIGIN POINT POINT_FOLLOW WORLDORIGIN`),...count(`GESTURE_SLOT_`,`ATTACK_AND_RELOAD GRENADE JUMP SWIM FLINCH VCD CUSTOM`),...count(`HITGROUP_`,`GENERIC HEAD CHEST STOMACH LEFTARM RIGHTARM LEFTLEG RIGHTLEG - - GEAR`),...count(`MAT_`,`ANTLION BLOODYFLESH CONCRETE DIRT EGGSHELL FLESH GRATE ALIENFLESH CLIP SNOW - PLASTIC METAL SAND FOLIAGE COMPUTER - - SLOSH TILE`,65),...count(`MAT_`,`GRASS VENT WOOD DEFAULT GLASS WARPSHIELD`,85),SURFDRAW_SKY:4,SURFDRAW_WATER:16,SURFDRAW_NODRAW:128},sr=[...`0123456789abcdefghijklmnopqrstuvwxyz`,...Array.from({length:10},(e,t)=>`pad_${t}`),...`pad_divide pad_multiply pad_minus pad_plus pad_enter pad_decimal lbracket rbracket semicolon apostrophe backquote comma period`.split(` `),...`slash backslash minus equal enter space backspace tab capslock numlock escape scrolllock insert delete home end pageup pagedown`.split(` `),...`break lshift rshift lalt ralt lcontrol rcontrol lwin rwin app up left down right`.split(` `),...Array.from({length:12},(e,t)=>`f${t+1}`)],cr=[`mouse_left`,`mouse_right`,`mouse_middle`,`mouse_4`,`mouse_5`,`mouse_wheel_up`,`mouse_wheel_down`],P=107,F={...count(`KEY_`,sr.join(` `).toUpperCase(),1),...count(`KEY_`,`CAPSLOCKTOGGLE NUMLOCKTOGGLE SCROLLLOCKTOGGLE`,104),KEY_FIRST:0,KEY_NONE:0,KEY_LAST:106,KEY_COUNT:107,...count(``,cr.join(` `).toUpperCase(),P),...flags(`IN_`,`ATTACK JUMP DUCK FORWARD BACK USE CANCEL LEFT RIGHT MOVELEFT MOVERIGHT ATTACK2 RUN RELOAD ALT1 ALT2 SCORE SPEED WALK ZOOM`),...flags(`IN_`,`WEAPON1 WEAPON2 BULLRUSH GRENADE1 GRENADE2`,20),MOUSE_FIRST:P,MOUSE_LAST:113,JOYSTICK_FIRST:114,JOYSTICK_LAST:161,BUTTON_CODE_INVALID:-1,BUTTON_CODE_NONE:0,BUTTON_CODE_LAST:171,BUTTON_CODE_COUNT:172},lr={FCVAR_ARCHIVE:128,FCVAR_USERINFO:512,FCVAR_REPLICATED:8192,FCVAR_DONTRECORD:131072,...count(`FSASYNC_ERR_`,`NOT_MINE RETRY_LATER ALIGNMENT FAILURE READING NOMEMORY UNKNOWNID FILEOPEN`,-8),FSASYNC_OK:0,...count(`FSASYNC_STATUS_`,`PENDING INPROGRESS ABORTED UNSERVICED`,1),...count(`NOTIFY_`,`GENERIC ERROR UNDO HINT CLEANUP`),...count(`HUD_PRINT`,`NOTIFY CONSOLE TALK CENTER`,1),...count(`CHAN_`,`AUTO WEAPON VOICE ITEM BODY STREAM STATIC`),MAX_EDICT_BITS:13},ur=Object.fromEntries([...`CRUSH BULLET SLASH BURN VEHICLE FALL BLAST CLUB SHOCK SONIC ENERGYBEAM PREVENT_PHYSICS_FORCE NEVERGIB ALWAYSGIB DROWN PARALYZE`.split(` `),...`NERVEGAS POISON RADIATION DROWNRECOVER ACID SLOWBURN REMOVENORAGDOLL PHYSGUN PLASMA AIRBOAT DISSOLVE BLAST_SURFACE DIRECT`.split(` `),...`BUCKSHOT SNIPER MISSILEDEFENSE`.split(` `)].map((e,t)=>[`DMG_${e}`,2**t])),dr=Object.freeze({...nr,...rr,...ir,...ar,...or,...F,...ur,DMG_GENERIC:0,...lr}),I=new Map([...sr.map((e,t)=>[e,t+1]),...cr.map((e,t)=>[e,P+t])]),ei=new Map(Object.entries({attack:F.IN_ATTACK,jump:F.IN_JUMP,duck:F.IN_DUCK,forward:F.IN_FORWARD,back:F.IN_BACK,use:F.IN_USE,left:F.IN_LEFT,right:F.IN_RIGHT,moveleft:F.IN_MOVELEFT,moveright:F.IN_MOVERIGHT,attack2:F.IN_ATTACK2,reload:F.IN_RELOAD,alt1:F.IN_ALT1,alt2:F.IN_ALT2,showscores:F.IN_SCORE,speed:F.IN_SPEED,walk:F.IN_WALK,zoom:F.IN_ZOOM,grenade1:F.IN_GRENADE1,grenade2:F.IN_GRENADE2})),L=new Map([...I].map(([e,t])=>[t,e])),ti={mouse_left:`MOUSE1`,mouse_right:`MOUSE2`,mouse_middle:`MOUSE3`,mouse_4:`MOUSE4`,mouse_5:`MOUSE5`,mouse_wheel_up:`MWHEELUP`,mouse_wheel_down:`MWHEELDOWN`},ni={lcontrol:`CTRL`,rcontrol:`RCTRL`,lshift:`SHIFT`,rshift:`RSHIFT`,lalt:`ALT`,ralt:`RALT`},ri={lbracket:`[`,rbracket:`]`,apostrophe:`'`,backquote:"`",comma:`,`,period:`.`,slash:`/`,backslash:`\\`,minus:`-`,equal:`=`},toGameName=e=>ti[e]??ni[e]??ri[e]??(e.startsWith(`pad_`)?`KP_${e.slice(4).toUpperCase()}`:e.length===1?e:e.toUpperCase()),toCommand=e=>[`noclip`,`invprev`,`invnext`,`impulse 100`].includes(e)?e:`+${e}`;function createClientApi(e){let{world:t}=e;e.onClose(t.players.on(`key`,(n,r,i,a)=>{n===t.localPlayer&&(i&&a&&e.callHost(`press_bind`,toCommand(a),!0,I.get(r))[0]&&(n.keybinds[r]=``),i&&r.startsWith(`mouse_wheel_`)&&e.callHost(`turn_wheel`,r.endsWith(`up`)?1:-1))})),e.onClose(t.chat.onShown((t,n,r)=>e.runHook(`OnPlayerChat`,e.getEntity(t),n,r,!1)[0]===!0));let n=new Map;return{is_key_down:e=>!!t.localPlayer?.keystate[L.get(e)],key_name:e=>L.has(e)?toGameName(L.get(e)):void 0,find_bound_key(e){let t=Object.keys(g).find(t=>toCommand(g[t])===e||g[t]===e);return t&&toGameName(t)},find_bind:e=>g[L.get(e)]?toCommand(g[L.get(e)]):void 0,cursor_place:()=>new i(...e.cursor),add_chat(e){let n=e.entries().map(([,e])=>{let t=e.get(2);return{text:e.get(1),color:t?[t.get(1),t.get(2),t.get(3)]:null}});t.chat.emitOutput({destination:`chat`,segments:n,text:n.map(({text:e})=>e).join(``)})},show_note(e,r){(e===void 0||n.get(e)!==r)&&(e!==void 0&&n.set(e,r),t.chat.emitOutput({destination:`center`,text:r}))},remove_note:e=>void n.delete(String(e))}}var ii=`armor collisionGroup effects gravity health isLocked material maxHealth moveType noDraw onFire skin solid wireName`.split(` `),ai=`accountId admin bot className createdAt creationId crouching deaths flashlight frags frozen godMode inVehicle mass model name ping skinCount speaking steamId steamId64 superAdmin team typing userGroup userId`.split(` `),oi=new Set(ii),si=new Set([...ii,...ai]),ci=new Set([`subMaterials`,`bodygroups`,`keyValues`]),li=new Set([`pos`,`angles`,`vel`,`angVel`,`boundsMin`,`boundsMax`,`eyePos`,`eyeAngles`]);function checkName(e,t){if(!e.has(t))throw Error(`There is no field "${t}"`);return t}function createEntityApi(e){let{world:t,isServer:n}=e,{entities:r,players:a,constraints:o}=t,s=new Map,find=e=>s.get(e)??r.getById(e),c={entities:{getAll:()=>[...r.getAll(),...s.values()]}},get=e=>{let t=find(e);if(!t)throw Error(`Tried to use a NULL entity!`);return t},getSlots=(e,t)=>get(e)[checkName(ci,t)],indexOf=e=>e?.entIndex,readTriple=e=>[e.get(1),e.get(2),e.get(3)],getConstraints=e=>o.constraints.filter(({ents:t})=>t.includes(e));function forgetLocal(e){o.forget(e,r),r.removeLocal(e),s.delete(e.entIndex)}e.onClose(()=>{for(let e of[...s.values()])forgetLocal(e)});let toList=e=>e.entries().map(([,e])=>e);return{is_model:rn,seat_types:[...en],entity_kind:e=>{let t=find(e);return t?t.isPlayer?`Player`:t.isVehicle?`Vehicle`:t.className.startsWith(`npc_`)?`NPC`:t.className.startsWith(`weapon_`)?`Weapon`:`Entity`:void 0},entity_name:e=>v(get(e)),get_field:(e,t)=>get(e)[checkName(si,t)],set_field(e,t,n){get(e)[checkName(oi,t)]=n},get_triple:(e,t)=>new i(...get(e)[checkName(li,t)]),set_triple(e,n,...r){let i=get(e);li.has(n)&&i[n]&&(n===`pos`||n===`angles`?rt(t,i,{[n]:r}):i[n]=le(r))},set_model:(e,t)=>nn(get(e),t),create_entity(e){if(!(r.circuit?.hasClass(e)&&e!==`prop_physics`))return E(t,{className:e}).entIndex},create_local(e){let n=E(t,{className:e},!0);return s.set(n.entIndex,n),n.entIndex},set_owner(e,t){get(e).ownerId=a.getById(t)?.steamId??`local`},get_slot:(e,t,n)=>getSlots(e,t)[n],set_slot(e,t,n,r){r===void 0||r===``?delete getSlots(e,t)[n]:getSlots(e,t)[n]=r},clear_slots(e,t){get(e)[checkName(ci,t)]=Object.create(null)},get_color(e){let{r:t,g:n,b:r,a}=ut(get(e));return new i(t,n,r,a)},set_color:(e,t,n,r,i)=>on(get(e),t,n,r,i),move_type:e=>st(get(e)),is_on_ground:e=>nt(get(e)),is_alive:e=>ct(get(e)),remove_entity(n){let i=get(n);if(i.isPlayer)throw Error(`A player cannot be removed.`);t.clock.createTimer(0,()=>{n<0?function removeLocal(t){s.has(t.entIndex)&&!e.isClosed&&(e.callHost(`entity_removed`,t.entIndex),forgetLocal(t))}(i):r.circuit?.remove(i)||r.remove(i)})},use_entity:(e,t)=>void a.useEntity(a.getById(t),get(e)),get_parent:e=>indexOf(o.getParent(get(e),r)),set_parent(e,t){t?o.setParent(get(e),get(t)):o.removeParent(get(e))},get_children:e=>o.getChildren(get(e),r,!n).filter(({entIndex:e})=>find(e)).map(indexOf),list_constraints:e=>getConstraints(get(e)).map(({id:e,type:t,ent1:n,ent2:r})=>[t,indexOf(n)??!1,indexOf(r)??!1,e]),add_constraint(e,t,n,r){return n===void 0?ot(get(t))?o.addConstraint(e,get(t),null).id:void 0:o.constrain(e,get(t),get(n),r===void 0?{}:{length:r})?.id},has_constraint:e=>o.constraints.some(t=>t.id===e),remove_constraint(e){let t=o.constraints.find(t=>t.id===e);t&&o.removeConstraint(t)},remove_constraints(e){let t=o.hasConstraints(get(e));return o.removeAll(get(e)),t},has_physics:e=>ot(get(e)),set_frozen:(e,t)=>et(get(e),t),set_mass:(e,t)=>dt(get(e),t),get_inertia:e=>new i(...tt(get(e))),set_inertia:(e,...t)=>{get(e).inertia=t},get_angle_velocity:e=>new i(...lt(get(e))),set_angle_velocity:(e,...t)=>it(get(e),t),local_player_index:()=>indexOf(t.localPlayer),list_players:e=>a.getAll().filter(({bot:t})=>!e||!t).map(indexOf),list_entities:()=>c.entities.getAll().map(indexOf),find_by_class:e=>u(c,e).map(indexOf),find_by_model:e=>_(c,e).map(indexOf),find_by_name:e=>ne(c,e).map(indexOf),find_in_sphere:(e,t,n,r)=>te(c,[e,t,n],r).map(indexOf),find_in_box:(e,t,n,r,i,a)=>d(c,[e,t,n],[r,i,a]).map(indexOf),list_teams:()=>[...h],set_team:(e,t)=>void a.setTeam(get(e),t),time_connected:e=>a.getTimeConnected(get(e)),get_vehicle:e=>indexOf(get(e).vehicle),get_driver:e=>indexOf(a.getAll().find(({vehicle:t})=>t&&t===get(e))),enter_vehicle:(e,t)=>a.enterVehicle(get(e),get(t)),leave_vehicle:e=>a.leaveVehicle(get(e)),held_keys:e=>[...ei].reduce((t,[n,r])=>t+(a.isBindDown(get(e),n)?r:0),0),kill_player:e=>void a.killPlayer(get(e)),say:(e,n,r)=>void t.chat.say(get(e),n,r),show_text(e,n,r){get(e)===t.localPlayer&&t.chat.emitOutput(n===`chat`?{destination:n,text:r,segments:[{color:null,text:r}]}:{destination:n,text:r})},get_owner:e=>indexOf(tn(t,get(e))),can_change(e,n){let i=a.getById(e),o=r.getById(n);return!!(i&&o)&&(tn(t,o)===i||i===t.localPlayer&&an({ownerId:`local`},o))},trace(e,t,n,i,a,o,s){let c=toList(n).map(e=>r.getById(e)),l=r.getAll().filter(e=>a?a.call(e.entIndex)[0]:!i||c.includes(e)),u=o?{min:readTriple(o),max:readTriple(s)}:null,d=f(l,readTriple(e),readTriple(t),i?[]:c,u);return d?{...d,Entity:indexOf(d.Entity)}:void 0},entities_on_line(e,t,n,i){let a={min:readTriple(n),max:readTriple(i)};return r.getAll().filter(n=>f([n],readTriple(e),readTriple(t),[],a)?.Hit).map(indexOf)}}}var normalizePath=e=>e.replace(/[\\/]+/g,`/`).replace(/^\/|\/$/g,``),toPathPattern=e=>RegExp(`^${e.replace(/[.+?^${}()|[\]\\]/g,`\\$&`).replaceAll(`*`,`.*`)}$`,`i`),ui={__proto__:null,nameasc:(e,t)=>e.name<t.name?-1:1,namedesc:(e,t)=>e.name<t.name?1:-1,dateasc:(e,t)=>e.time-t.time,datedesc:(e,t)=>t.time-e.time},R=new DataView(new ArrayBuffer(8)),toView=e=>{let t=D(e);return new DataView(t.buffer,t.byteOffset,t.length)},takeBytes=e=>new Uint8Array(R.buffer.slice(0,e)),di={bytes_to_number:e=>e.length===4?toView(e).getFloat32(0,!0):toView(e).getFloat64(0,!0),number_to_bytes(e,t){return t===4?R.setFloat32(0,e,!0):R.setFloat64(0,e,!0),takeBytes(t)},bytes_to_uint64:e=>String(toView(e).getBigUint64(0,!0)),uint64_to_bytes(e){return R.setBigUint64(0,BigInt.asUintN(64,BigInt(/^\d+$/.test(e)?e:0)),!0),takeBytes(8)}};function createFileApi({scripts:e,files:t}){let locate=(e,t)=>{let n=normalizePath(e);if(t===`DATA`)return{isData:!0,name:n.toLowerCase()};if(t===`LUA`)return{isData:!1,name:n};let[,r,i]=/^(data|lua)(?:\/(.*))?$/i.exec(n)??[];return r?r.toLowerCase()===`data`?{isData:!0,name:(i??``).toLowerCase()}:{isData:!1,name:i??``}:null},find=(n,r)=>{let i=locate(n,r);return i?i.isData?t.get(i.name):e.has(i.name)?{data:e.get(i.name),time:1}:null:null},listAll=n=>n?n.isData?t.listAll():[...e.keys()]:[],isFolder=(e,t)=>{let n=locate(e,t);return!!n&&(n.name===``||listAll(n).some(e=>e.startsWith(`${n.name}/`)))},toDataPath=e=>{let t=normalizePath(e).toLowerCase();return t.split(`/`).some(e=>e===`..`||e===`.`)?null:t},change=(e,t)=>{let n=toDataPath(e);return n!==null&&t(n)};return{...di,read_code:t=>e.get(t),read_file:(e,t)=>find(e,t)?.data,file_time:(e,t)=>find(e,t)?.time??0,file_exists:(e,t)=>find(e,t)!==null||isFolder(e,t),is_folder:isFolder,write_file:(e,n,r)=>change(e,e=>t.write(e,n,r)),delete_file:e=>change(e,e=>t.remove(e)),create_folder:e=>change(e,e=>t.addFolder(e)),find_files(e,n,r=`nameasc`){let a=e.lastIndexOf(`/`)+1,o=locate(e.slice(0,a),n),s=toPathPattern(e.slice(a)),c=o?.name?`${o.name}/`:``,l=[new Map,new Map];for(let e of listAll(o)){if(!e.startsWith(c))continue;let[n,...r]=e.slice(c.length).split(`/`);if(!n||!s.test(n))continue;let i=o.isData?t.get(e)?.time??0:1,a=l[+!!r.length];a.set(n,{name:n,time:Math.max(i,a.get(n)?.time??0)})}return new i(...l.map(e=>[...e.values()].sort(ui[r]??ui.nameasc).map(({name:e})=>e)))}}}var ea=String.raw`
local host = ...
local pairs, ipairs, tonumber, tostring, unpack = pairs, ipairs, tonumber, tostring, unpack

--- A frame of the page

local frame_time
function host.start_frame(seconds)
	frame_time = seconds
	hook.Run("PreRender")
end
function FrameTime() return frame_time or host.frame_time() end
RealFrameTime, engine.AbsoluteFrameTime = FrameTime, FrameTime

--- Keys

input = {
	IsKeyDown = host.is_key_down, IsMouseDown = host.is_key_down, IsButtonDown = host.is_key_down, GetKeyName = host.key_name,
	LookupBinding = host.find_bound_key, LookupKeyBinding = host.find_bind,
	GetCursorPos = host.cursor_place, SetCursorPos = function() end, SelectWeapon = function() end, GetAnalogValue = function() return 0 end
}
function input.IsShiftDown() return input.IsKeyDown(KEY_LSHIFT) or input.IsKeyDown(KEY_RSHIFT) end
function input.IsControlDown() return input.IsKeyDown(KEY_LCONTROL) or input.IsKeyDown(KEY_RCONTROL) end

-- As CUserCmd, with what somebody asks for
local Command = host.new_kind("CUserCmd", TYPE_USERCMD)
function Command:GetMouseWheel() return self.wheel end
function host.turn_wheel(delta) hook.Run("StartCommand", LocalPlayer(), setmetatable({ wheel = delta }, Command)) end
--- Hook "PlayerBindPress": returns whether the key does nothing else
function host.press_bind(bind, is_down, code) return hook.Run("PlayerBindPress", LocalPlayer(), bind, is_down, code) == true end

gui = { IsGameUIVisible = function() return false end, IsConsoleVisible = function() return false end }
local is_cursor_visible = false
function gui.EnableScreenClicker(is_on) is_cursor_visible = is_on end
function gui.ScreenToVector(x, y) return util.AimVector(EyeAngles(), 90, x, y, host.screen_size()) end
gui.MouseX, gui.MouseY = function() return (input.GetCursorPos()) end, function() return (select(2, input.GetCursorPos())) end

--- Chat and notes

chat = {}
function chat.AddText(...)
	local parts, color = {}, nil
	for _, part in ipairs { ... } do
		if istable(part) and part.r then color = { part.r, part.g, part.b }
		elseif isentity(part) and part:IsPlayer() then
			local team_color = team.GetColor(part:Team())
			parts[#parts + 1] = { part:Nick(), { team_color.r, team_color.g, team_color.b } }
		else parts[#parts + 1] = { tostring(part), color } end
	end
	host.add_chat(parts)
end
function chat.PlaySound() end
function chat.GetChatBoxPos() return 0, 0 end
function chat.GetChatBoxSize() return 400, 200 end
-- The chat of the page is never closed by a script
chat.Open, chat.Close = function() end, function() end

notification = { Kill = host.remove_note }
function notification.AddLegacy(text, _, seconds) host.show_note(nil, tostring(text), seconds) end
function notification.AddProgress(id, text, part) host.show_note(tostring(id), part and ("%s %d%%"):format(text, part * 100) or tostring(text)) end
function GAMEMODE:AddNotify(text, kind, seconds) notification.AddLegacy(text, kind, seconds) end

--- Panels. There is only the one that loads pictures: a page with one picture in it, SF.HttpTextureLoader of sflib.lua writes it

vgui = {}
local Panel = host.new_kind("Panel", TYPE_PANEL)
function Panel:IsValid() return not self.is_removed end
function Panel:Remove() self.is_removed = true end
function Panel:__tostring() return "Panel [" .. (self.class or "World") .. "]" end
for name in ("SetSize SetPos SetMouseInputEnabled SetKeyboardInputEnabled Hide Show SetVisible SetPaintedManually"):gmatch("%S+") do
	Panel[name] = function() end
end

local world_panel = setmetatable({}, Panel)
function vgui.GetWorldPanel() return world_panel end
function vgui.CursorVisible() return is_cursor_visible end
function vgui.GetKeyboardFocus() end
vgui.GetHoveredPanel = vgui.GetKeyboardFocus

local PAGE_SIZE = 1024
local last_page = 0
local Page = {}
for name, method in pairs(Panel) do Page[name] = method end
Page.__index = Page
function vgui.Create(class)
	if class ~= "DHTML" and class ~= "HTML" then return nil end
	last_page = last_page + 1
	local name = "outwire/page" .. last_page
	local panel = setmetatable({ class = class, functions = {}, x = 0, y = 0, width = 0, height = 0, is_smooth = true }, Page)
	panel.target = GetRenderTarget(name, PAGE_SIZE, PAGE_SIZE)
	panel.material = CreateMaterial(name, "UnlitGeneric", { ["$vertexcolor"] = 1, ["$ignorez"] = 1 })
	panel.material:SetTexture("$basetexture", panel.target)
	panel.picture = host.create_texture(name)
	return panel
end
function Page:AddFunction(library, name, fn) self.functions[library .. "." .. name] = fn end
function Page:SetHTML() timer.Simple(0, function() if self.OnFinishLoadingDocument then self:OnFinishLoadingDocument("about:blank") end end) end
Page.OpenURL = Page.SetHTML
function Page:GetHTMLMaterial() return self.material end
function Page:UpdateHTMLTexture()
	host.place_picture(self.target.id, self.picture, self.x, self.y, self.width, self.height, self.is_smooth)
end
local function tell(self, name, ...)
	local fn = self.functions["sf." .. name]
	if fn then fn(...) end
end
function Page:RunJavascript(code)
	local address = code:match('img%.src="(.*)";')
	if address then
		address = address:gsub("\\(.)", "%1")
		self.x, self.y, self.width, self.height, self.is_smooth = 0, 0, 0, 0, true
		host.load_address(self.picture, address, function(width, height)
			if not width then return tell(self, "imageErrored") end
			self.width, self.height = width, height
			tell(self, "imageLoaded", width, height)
		end)
		return
	end
	local function read(pattern) return tonumber((code:match(pattern))) end
	self.x, self.y = read("left='([^']*)px'") or self.x, read("top='([^']*)px'") or self.y
	self.width, self.height = read("img%.width=([^;]*);") or self.width, read("img%.height=([^;]*);") or self.height
	self.is_smooth = not code:find("'pixelated'", 1, true)
	if code:find("renderImage()", 1, true) then timer.Simple(0, function() tell(self, "imageLoaded", self.width, self.height) end) end
end

--- What the game adds to the view of the player, which is not drawn

halo = { Add = function() end, RenderedEntity = function() return NULL end }
hook.Add("PostDrawEffects", "RenderHalos", function() end)
function AddWorldTip() end
function Wire_Render() end
function Wire_UpdateRenderBounds() end
function SetClipboardText() end
function util.GetPixelVisibleHandle() return {} end
function util.PixelVisible() return 0 end
function util.ScreenShake() end
function util.GetSunInfo() end
function util.GetModelMeshes() end
function DEFINE_BASECLASS(name) BaseClass = baseclass.Get(name) end
host.stubs["toolscreen.lua"] = function() end
host.stubs["starfall/toolscreen.lua"] = host.stubs["toolscreen.lua"]
local E, P = FindMetaTable("Entity"), FindMetaTable("Player")

--- Pictures of screens and HUDs. Each has a texture, the original code of the screen draws on it

local pictures = {} -- key -> { id, width, height }
local function get_picture(key, width, height, scale)
	local picture = pictures[key]
	if not picture or picture.width ~= width or picture.height ~= height then
		if picture then host.remove_picture(picture.id) end
		picture = { id = host.create_picture(width, height, scale), width = width, height = height }
		pictures[key] = picture
	end
	return picture
end
local entity_removed = host.entity_removed
function host.entity_removed(index)
	if pictures[index] then host.remove_picture(pictures[index].id) end
	pictures[index] = nil
	return entity_removed(index)
end

--- What ENT:DrawTranslucent() does, without the world around it
function host.draw_screen(index)
	local ent = Entity(index)
	local fields = host.get_fields(ent)
	if not fields or not fields.ScreenQuad then return end
	fields.Transform.matrix = ent:GetWorldTransformMatrix() * fields.ScreenMatrix
	local width, height = ent:GetResolution()
	if not (width > 0 and width < 4096) then width = height end -- a model without a size
	local picture, color = get_picture(index, math.Round(width), height), fields.ScreenQuad[5]
	host.begin_picture(picture)
	host.clear(color.r, color.g, color.b, color.a, true, true)
	render.PushFilterMag(TEXFILTER.ANISOTROPIC)
	render.PushFilterMin(TEXFILTER.ANISOTROPIC)
	ProtectedCall(fields.RenderScreen, ent)
	host.end_picture()
end
--- What ENT:Draw() of an entity draws on a plane that lies at the middle of the world, size: how much of it is to be seen.
--- Its picture has width x height units, each of them has scale pixels
function host.draw_plane(index, size, width, height, scale)
	local ent = Entity(index)
	local fields = host.get_fields(ent)
	if not fields or not fields.Draw then return end
	host.begin_picture(get_picture(index, width, height, scale))
	host.clear(0, 0, 0, 0, true, true)
	host.start_plane({ left = -size / 2, top = size / 2, right = size / 2, bottom = -size / 2 })
	ProtectedCall(fields.Draw, ent, 0)
	host.end_camera()
	host.end_picture()
end
--- What all chips draw on the HUD of the player
function host.draw_hud()
	local width, height = host.screen_size()
	local picture = get_picture("hud", width, height)
	host.begin_picture(picture)
	host.clear(0, 0, 0, 0, true, true)
	for _, event in ipairs { "PreDrawHUD", "HUDPaint", "PostDrawHUD" } do hook.Run(event) end
	host.end_picture()
end
function host.has_hud(index) return SF.IsHUDActive(Entity(index)) == true end

--- The pointer of the page is on a screen: the player looks at that place from right in front of it

local eyes -- { pos, direction }
function host.point_at(index, x, y)
	local fields = index and host.get_fields(Entity(index))
	eyes = nil
	if not fields or not fields.Transform then return end
	local matrix = fields.Transform.matrix
	local normal = -matrix:GetUp():GetNormalized()
	eyes = { matrix * Vector(x, y, 0) + normal * 50, -normal }
end
local function look_from(kind, name, get)
	local original = kind[name]
	kind[name] = function(self)
		if eyes and self == LocalPlayer() then return get() end
		return original(self)
	end
end
look_from(E, "EyePos", function() return Vector(eyes[1]) end)
look_from(E, "EyeAngles", function() return eyes[2]:Angle() end)
look_from(P, "GetAimVector", function() return Vector(eyes[2]) end)
`,ta=String.raw`
local host = ...
local pairs, ipairs, tonumber, tostring, unpack, istable, isstring = pairs, ipairs, tonumber, tostring, unpack, istable, isstring
local floor, max, min, abs = math.floor, math.max, math.min, math.abs
local function silent(library, names) for name in names:gmatch("%S+") do library[name] = function() end end end

ScrW, ScrH = function() return (host.view_size()) end, function() return (select(2, host.view_size())) end

--- Textures: { id, name, width, height }

local ITexture = host.new_kind("ITexture", TYPE_TEXTURE)
local textures = {} -- name in lower case -> texture
local function new_texture(id, name, width, height)
	return setmetatable({ id = id, name = name, width = width, height = height }, ITexture)
end
function ITexture:GetName() return self.name end
function ITexture:Width() return self.width end
function ITexture:Height() return self.height end
ITexture.GetMappingWidth, ITexture.GetMappingHeight = ITexture.Width, ITexture.Height
function ITexture:IsError() return false end
function ITexture:IsErrorTexture() return false end
function ITexture:GetColor() return Color(255, 255, 255) end
function ITexture:Download() end
function ITexture:__tostring() return "ITexture [" .. self.name .. "]" end

function GetRenderTarget(name, width, height)
	local key = name:lower()
	if not textures[key] then textures[key] = new_texture(host.create_target(name, width, height), key, width, height) end
	return textures[key]
end
function GetRenderTargetEx(name, width, height) return GetRenderTarget(name, width, height) end

--- Materials: what they have is in values, by names in lower case

local IMaterial = host.new_kind("IMaterial", TYPE_MATERIAL)
local materials = {}
local function new_material(id, name, shader) return setmetatable({ id = id, name = name, shader = shader, values = {} }, IMaterial) end

function CreateMaterial(name, shader, values)
	local key = name:lower()
	if materials[key] then return materials[key] end
	local material = new_material(host.create_material(key, shader), "!" .. key, shader)
	materials[key] = material
	for name, value in pairs(values or {}) do
		if isstring(value) and tonumber(value) then value = tonumber(value) end
		if isstring(value) and name:lower():find("texture$") then material:SetTexture(name, value)
		elseif isstring(value) then material:SetString(name, value)
		elseif isnumber(value) then material:SetFloat(name, value) end
	end
	return material
end

--- A picture out of a file, which is there a moment later
local function load_picture(material, path)
	local data = file.Read("materials/" .. path, "GAME") or file.Read(path, "GAME")
	local texture = new_texture(host.create_texture(path), path, 1, 1)
	material:SetTexture("$basetexture", texture)
	if not data then material.is_error = true return end
	host.load_picture(texture.id, data, function(width, height)
		if width then texture.width, texture.height = width, height end
	end)
end
function Material(path, options)
	local key = path:lower():gsub("\\", "/")
	if key:sub(1, 1) == "!" then return materials[key:sub(2)] or Material("error") end
	if materials[key] then return materials[key], 0 end
	local id, texture, shader = host.game_material(key)
	local material = new_material(id, key, shader)
	materials[key] = material
	if texture then material.values["$basetexture"] = new_texture(texture, key, 64, 64) end
	if key:find("%.png$") or key:find("%.jpe?g$") then
		load_picture(material, key)
		if options and options:find("noclamp") then material:SetFloat("$noclamp", 1) end
	end
	return material, 0
end

function IMaterial:GetName() return self.name end
function IMaterial:GetShader() return self.shader end
function IMaterial:IsError() return self.is_error or false end
function IMaterial:__tostring() return "Material [" .. self.name .. "]" end
function IMaterial:Recompute() end
local function get_size(name)
	return function(self)
		local texture = self.values["$basetexture"]
		return getmetatable(texture) == ITexture and texture[name] or 32
	end
end
IMaterial.Width, IMaterial.Height = get_size("width"), get_size("height")
function IMaterial:GetColor() return Color(255, 255, 255) end
function IMaterial:GetKeyValues() return table.Copy(self.values) end

local function set_value(self, key, value, is_texture)
	key = key:lower()
	self.values[key] = value
	if is_texture then host.set_material(self.id, key, value.id, true)
	elseif istable(value) then
		local list = {}
		for i = 1, getmetatable(value) == FindMetaTable("VMatrix") and 16 or 3 do list[i] = value[i] end
		host.set_material(self.id, key, list)
	else host.set_material(self.id, key, value) end
end
function IMaterial:SetFloat(key, value) set_value(self, key, tonumber(value) or 0) end
function IMaterial:SetInt(key, value) set_value(self, key, math.Truncate(tonumber(value) or 0)) end
function IMaterial:SetString(key, value) set_value(self, key, tostring(value)) end
function IMaterial:SetVector(key, value) set_value(self, key, Vector(value)) end
IMaterial.SetVector4D = function(self, key, x, y, z) set_value(self, key, Vector(x, y, z)) end
function IMaterial:SetMatrix(key, value) set_value(self, key, Matrix(value)) end
function IMaterial:SetUndefined(key) set_value(self, key, nil) end
function IMaterial:SetTexture(key, texture)
	if texture == nil then return set_value(self, key, nil) end
	if isstring(texture) then
		local name = texture:lower()
		if not textures[name] then
			local _, id = host.game_material(name)
			textures[name] = new_texture(id or host.white_texture(), name, 64, 64)
		end
		texture = textures[name]
	end
	set_value(self, key, texture, true)
end
local function get_value(self, key) return self.values[key:lower()] end
function IMaterial:GetFloat(key) return tonumber(get_value(self, key)) end
function IMaterial:GetInt(key) local value = tonumber(get_value(self, key)) return value and math.Truncate(value) end
function IMaterial:GetString(key)
	local value = get_value(self, key)
	if value == nil then return nil end
	return getmetatable(value) == ITexture and value.name or istable(value) and ("[%f %f %f]"):format(value[1], value[2], value[3]) or tostring(value)
end
function IMaterial:GetTexture(key) local value = get_value(self, key) return getmetatable(value) == ITexture and value or nil end
function IMaterial:GetVector(key) local value = get_value(self, key) return isvector(value) and Vector(value) or nil end
IMaterial.GetVectorLinear = IMaterial.GetVector
function IMaterial:GetMatrix(key) local value = get_value(self, key) return ismatrix(value) and Matrix(value) or nil end

--- surface

surface = {
	SetTextColor = function(r, g, b, a) if istable(r) then r, g, b, a = r.r, r.g, r.b, r.a end host.text_color(r, g, b, a or 255) end,
	SetTextPos = host.text_place, DrawText = function(text) host.draw_text(tostring(text)) end,
	DrawRect = host.draw_rect, DrawLine = host.draw_line,
	DrawTexturedRect = function(x, y, w, h) host.draw_picture(x, y, w, h) end,
	DrawTexturedRectUV = host.draw_picture, DrawTexturedRectRotated = host.draw_turned,
	ScreenWidth = function() return (host.screen_size()) end, ScreenHeight = function() return (select(2, host.screen_size())) end,
	SetAlphaMultiplier = function() end, GetHUDTexture = function() end
}
local draw_color = Color(255, 255, 255)
function surface.SetDrawColor(r, g, b, a)
	if istable(r) then r, g, b, a = r.r, r.g, r.b, r.a end
	a = a or 255
	draw_color.r, draw_color.g, draw_color.b, draw_color.a = r, g, b, a
	host.draw_color(r, g, b, a)
end
function surface.GetDrawColor() return Color(draw_color:Unpack()) end
function surface.SetMaterial(material) host.use_surface_material(material.id) end
local texture_ids, texture_names = {}, {}
function surface.GetTextureID(name)
	if not texture_ids[name] then
		texture_names[#texture_names + 1] = name
		texture_ids[name] = #texture_names
	end
	return texture_ids[name]
end
function surface.SetTexture(id)
	if texture_names[id] then surface.SetMaterial(Material(texture_names[id])) else host.use_surface_material(nil) end
end
function surface.DrawOutlinedRect(x, y, w, h, thickness)
	thickness = thickness or 1
	host.draw_rect(x, y, w, thickness)
	host.draw_rect(x, y + h - thickness, w, thickness)
	host.draw_rect(x, y + thickness, thickness, h - thickness * 2)
	host.draw_rect(x + w - thickness, y + thickness, thickness, h - thickness * 2)
end
function surface.DrawCircle(x, y, radius, r, g, b, a)
	if istable(r) then r, g, b, a = r.r, r.g, r.b, r.a end
	host.draw_ring(x, y, radius, r or 255, g or 255, b or 255, a or 255)
end
function surface.DrawPoly(vertices)
	local list = {}
	for i, vertex in ipairs(vertices) do
		list[i * 4 - 3], list[i * 4 - 2], list[i * 4 - 1], list[i * 4] = vertex.x or 0, vertex.y or 0, vertex.u or 0, vertex.v or 0
	end
	host.draw_poly(list)
end
function surface.PlaySound(path) host.emit_sound(host.local_player():EntIndex(), path, 75, 100, 1) end

local is_clipping_off = false
function surface.DisableClipping(is_off)
	local old = is_clipping_off
	is_clipping_off = is_off
	return old
end
DisableClipping = surface.DisableClipping

function surface.CreateFont(name, data) host.create_font(name, data) end
local used_font
function surface.SetFont(name)
	if name ~= used_font then host.use_font(name) end
	used_font = name
end
function surface.GetTextSize(text) return host.text_size(tostring(text)) end

--- draw

draw = { NoTexture = function() surface.SetTexture(0) end }
function draw.GetFontHeight(font)
	surface.SetFont(font)
	return (select(2, surface.GetTextSize("W")))
end
local function align(x, y, w, h, xalign, yalign)
	if xalign == TEXT_ALIGN_CENTER then x = x - w / 2 elseif xalign == TEXT_ALIGN_RIGHT then x = x - w end
	if yalign == TEXT_ALIGN_CENTER then y = y - h / 2 elseif yalign == TEXT_ALIGN_BOTTOM then y = y - h end
	return x, y
end
function draw.SimpleText(text, font, x, y, color, xalign, yalign)
	text, color = tostring(text), color or color_white
	surface.SetFont(font or "DermaDefault")
	local w, h = surface.GetTextSize(text)
	x, y = align(x or 0, y or 0, w, h, xalign or TEXT_ALIGN_LEFT, yalign or TEXT_ALIGN_TOP)
	surface.SetTextPos(math.ceil(x), math.ceil(y))
	surface.SetTextColor(color.r, color.g, color.b, color.a)
	surface.DrawText(text)
	return w, h
end
function draw.SimpleTextOutlined(text, font, x, y, color, xalign, yalign, width, outline)
	local step = max(1, width * 2 / 3)
	for dx = -width, width, step do
		for dy = -width, width, step do draw.SimpleText(text, font, x + dx, y + dy, outline, xalign, yalign) end
	end
	return draw.SimpleText(text, font, x, y, color, xalign, yalign)
end
--- Several lines, each with its own place. A tab goes to the next 50 pixels
function draw.DrawText(text, font, x, y, color, xalign)
	color = color or color_white
	surface.SetFont(font or "DermaDefault")
	surface.SetTextColor(color.r, color.g, color.b, color.a)
	local _, height = surface.GetTextSize("\n")
	height = height / 2
	for line in (tostring(text) .. "\n"):gmatch("([^\n]*)\n") do
		local at = x
		if xalign == TEXT_ALIGN_CENTER or xalign == TEXT_ALIGN_RIGHT then at = align(x, y, surface.GetTextSize(line), 0, xalign) end
		for part, tabs in (line .. "\t"):gmatch("([^\t]*)(\t+)") do
			if part ~= "" then
				surface.SetTextPos(math.ceil(at), math.ceil(y))
				surface.DrawText(part)
				at = at + surface.GetTextSize(part)
			end
			at = math.ceil((at + 50 * #tabs) / 50) * 50
		end
		y = y + height
	end
end
function draw.Text(data)
	return draw.SimpleText(data.text, data.font, data.pos[1], data.pos[2], data.color, data.xalign, data.yalign)
end
function draw.RoundedBoxEx(size, x, y, w, h, color, left_top, right_top, left_bottom, right_bottom)
	color = color or color_white
	surface.SetDrawColor(color.r, color.g, color.b, color.a)
	draw.NoTexture()
	size = min(floor(size), floor(w / 2), floor(h / 2))
	if size <= 0 then return surface.DrawRect(x, y, w, h) end
	local points, steps = {}, max(3, min(16, size))
	local function corner(is_round, cx, cy, from)
		if not is_round then
			local dx, dy = from >= 90 and from < 270 and -size or size, from < 180 and size or -size
			points[#points + 1] = { x = cx + dx, y = cy + dy }
			return
		end
		for i = 0, steps do
			local angle = math.rad(from + 90 * i / steps)
			points[#points + 1] = { x = cx + math.cos(angle) * size, y = cy + math.sin(angle) * size }
		end
	end
	corner(right_bottom, x + w - size, y + h - size, 0)
	corner(left_bottom, x + size, y + h - size, 90)
	corner(left_top, x + size, y + size, 180)
	corner(right_top, x + w - size, y + size, 270)
	surface.DrawPoly(points)
end
function draw.RoundedBox(size, x, y, w, h, color) draw.RoundedBoxEx(size, x, y, w, h, color, true, true, true, true) end

--- cam

cam = {}
function cam.Start(view)
	if view.x or view.y or view.w or view.h then
		local width, height = host.view_size()
		host.next_camera_view(view.x or 0, view.y or 0, view.w or width, view.h or height)
	end
	if view.type == "2D" then return host.start_plane(view.ortho) end
	local width, height = host.view_size()
	local part = view.offcenter and {
		left = view.offcenter.left / width, right = view.offcenter.right / width, top = view.offcenter.top / height, bottom = view.offcenter.bottom / height
	}
	host.start_camera(view.origin or EyePos(), view.angles or EyeAngles(), {
		fov = view.fov, aspect = view.aspect, near = view.znear, far = view.zfar, part = part, ortho = view.ortho
	})
end
function cam.Start2D() host.start_plane() end
function cam.Start3D(origin, angles, fov, x, y, w, h, near, far)
	cam.Start { type = "3D", origin = origin, angles = angles, fov = fov, x = x, y = y, w = w, h = h, znear = near, zfar = far }
end
cam.End, cam.End2D, cam.End3D = host.end_camera, host.end_camera, host.end_camera
function cam.Start3D2D(pos, angles, scale)
	local matrix = Matrix()
	matrix:SetAngles(angles)
	matrix:SetTranslation(pos)
	matrix:Scale(Vector(scale, -scale, 1))
	cam.PushModelMatrix(matrix)
end
function cam.PushModelMatrix(matrix, is_inside) host.push_model(is_inside or false, matrix:Unpack()) end
cam.PopModelMatrix, cam.End3D2D = host.pop_model, host.pop_model
function cam.GetModelMatrix()
	local matrix = Matrix()
	matrix:SetUnpacked(host.get_model())
	return matrix
end
silent(cam, "IgnoreZ StartOrthoView EndOrthoView")
FindMetaTable("Vector").ToScreen = function(self)
	local x, y, is_visible = host.to_screen(self[1], self[2], self[3])
	return { x = x, y = y, visible = is_visible }
end
function EyePos() return host.local_player():EyePos() end
function EyeAngles() return host.local_player():EyeAngles() end
function EyeVector() return EyeAngles():Forward() end
MainEyePos, MainEyeAngles = EyePos, EyeAngles

--- render

render = {
	SetViewPort = host.set_view, Clear = host.clear, ClearStencil = host.clear_stencil, ClearDepth = host.clear_depth,
	ClearBuffersObeyStencil = host.clear_obeying, ClearStencilBufferRectangle = host.clear_stencil_rect,
	SetScissorRect = host.set_scissor, OverrideBlend = host.override_blend, OverrideDepthEnable = host.override_depth,
	CapturePixels = host.capture_pixels, ReadPixel = host.read_pixel, StartBeam = host.start_beam, EndBeam = host.end_beam
}
local DX = { SupportsPixelShaders_1_4 = true, SupportsPixelShaders_2_0 = true, SupportsVertexShaders_2_0 = true, SupportsHDR = false }
for name, value in pairs(DX) do render[name] = function() return value end end
function render.GetDXLevel() return 95 end
function render.SetStencilEnable(is_on) host.set_stencil("isOn", is_on and true or false) end
local STENCIL = {
	CompareFunction = "compare", FailOperation = "fail", PassOperation = "pass", ZFailOperation = "zFail", ReferenceValue = "reference",
	TestMask = "testMask", WriteMask = "writeMask"
}
for name, field in pairs(STENCIL) do render["SetStencil" .. name] = function(value) host.set_stencil(field, value) end end
function render.OverrideAlphaWriteEnable() end
render.OverrideColorWriteEnable = render.OverrideAlphaWriteEnable
function render.CullMode(mode) host.cull_clockwise(mode == MATERIAL_CULLMODE_CW) end

local targets = {} -- of PushRenderTarget()
local target -- nil: the screen of the game or that of a chip
function render.GetRenderTarget() return target end
function render.PushRenderTarget(texture, x, y, w, h)
	targets[#targets + 1] = { target }
	target = texture
	if h then host.push_target(texture and texture.id, x, y, w, h) else host.push_target(texture and texture.id) end
end
function render.PopRenderTarget()
	local old = table.remove(targets)
	if not old then return end
	target = old[1]
	host.pop_target()
end
local picture -- number of the one on a card that is drawn now
function render.SetRenderTarget(texture)
	target = texture
	host.set_target(texture and texture.id or picture)
end
--- A picture on a card begins: scripts see no target, as if it were the view of the player
function host.begin_picture(texture)
	targets, target, picture = {}, nil, texture.id
	host.push_target(texture.id)
	host.start_plane()
end
function host.end_picture()
	local id = picture
	picture = nil
	host.show_picture(id)
end
function render.ClearRenderTarget(texture, color)
	render.PushRenderTarget(texture)
	render.Clear(color.r, color.g, color.b, color.a, true, true)
	render.PopRenderTarget()
end
function render.CopyTexture(from, to)
	render.PushRenderTarget(to)
	render.DrawTextureToScreen(from)
	render.PopRenderTarget()
end
function render.BlurRenderTarget(texture, x, y, passes) host.blur(texture.id, x, y, passes) end
function render.Capture(data)
	return host.capture(data.x or 0, data.y or 0, data.w, data.h, data.format == "png" and "png" or "jpeg", (data.quality or 90) / 100)
end

local copier = CreateMaterial("outwire/copy", "UnlitGeneric", { ["$ignorez"] = 1 })
function render.DrawTextureToScreen(texture) render.DrawTextureToScreenRect(texture, 0, 0, ScrW(), ScrH()) end
function render.DrawTextureToScreenRect(texture, x, y, w, h)
	copier:SetTexture("$basetexture", texture)
	render.SetMaterial(copier)
	cam.Start2D()
	render.DrawQuad(Vector(x, y), Vector(x + w, y), Vector(x + w, y + h), Vector(x, y + h), color_white)
	cam.End2D()
end
function render.DrawScreenQuad()
	cam.Start2D()
	render.DrawQuad(Vector(0, 0), Vector(ScrW(), 0), Vector(ScrW(), ScrH()), Vector(0, ScrH()), color_white)
	cam.End2D()
end
render.SetColorMaterial = function() host.use_material(nil) end
local ignoring = CreateMaterial("outwire/color_ignorez", "UnlitGeneric", { ["$vertexcolor"] = 1, ["$vertexalpha"] = 1, ["$ignorez"] = 1 })
function render.SetMaterial(material) host.use_material(material and material.id) end
function render.SetColorMaterialIgnoreZ() render.SetMaterial(ignoring) end

local tint, blend = { 1, 1, 1 }, 1
local function set_tint() host.set_tint(tint[1], tint[2], tint[3], blend) end
function render.SetColorModulation(r, g, b) tint = { r, g, b } set_tint() end
function render.GetColorModulation() return unpack(tint) end
function render.SetBlend(value) blend = value set_tint() end
function render.GetBlend() return blend end

--- The light of meshes: one color for each of the six directions
local light, is_light_on = {}, true
function render.SetModelLighting(side, r, g, b)
	light[side + 1] = { r, g, b }
	host.set_light(is_light_on, light)
end
function render.ResetModelLighting(r, g, b)
	for side = 1, 6 do light[side] = { r, g, b } end
	host.set_light(is_light_on, light)
end
function render.SuppressEngineLighting(is_suppressed) host.set_light(is_light_on, light) end
function render.SetLightingMode(mode)
	is_light_on = mode ~= 1
	host.set_light(is_light_on, light)
end
render.ResetModelLighting(1, 1, 1)

for _, kind in ipairs { "Mag", "Min" } do
	render["PushFilter" .. kind] = function(filter) host.push_filter(kind:lower(), filter) end
	render["PopFilter" .. kind] = function() host.pop_filter(kind:lower()) end
end
local is_clipping = false
function render.EnableClipping(is_on)
	local old = is_clipping
	is_clipping = is_on
	return old
end
silent(render, "PushCustomClipPlane PopCustomClipPlane SetWriteDepthToDestAlpha DepthRange SetToneMappingScaleLinear FogMode FogStart FogEnd FogColor "
	.. "FogMaxDensity SetFogZ SetLocalModelLights SetLightmapTexture SetAmbientLight UpdateScreenEffectTexture UpdateRefractTexture "
	.. "UpdateFullScreenDepthTexture RenderView RenderHUD RenderScene SetShadowColor SetShadowDirection SetShadowDistance SetShadowsDisabled "
	.. "RedownloadAllLightmaps Spin PushFlashlightMode PopFlashlightMode SetGoalToneMappingScale TurnOnToneMapping MaterialOverride "
	.. "MaterialOverrideByIndex BrushMaterialOverride ModelMaterialOverride WorldMaterialOverride")
function render.GetToneMappingScaleLinear() return Vector(1, 1, 1) end
function render.GetFogColor() return 0, 0, 0 end
function render.GetFogMaxDensity() return 0 end
function render.GetHDREnabled() return false end
function render.GetFogMode() return MATERIAL_FOG_NONE end
function render.GetFogDistances() return 0, 0, 0 end
function render.GetLightColor() return Vector(1, 1, 1) end
render.ComputeLighting, render.ComputeDynamicLighting, render.GetAmbientLightColor = render.GetLightColor, render.GetLightColor, render.GetLightColor
render.GetSurfaceColor = render.GetLightColor
function render.GetScreenEffectTexture(index) return GetRenderTarget("_rt_FullFrameFB" .. (index or 0), 512, 512) end
render.GetRefractTexture, render.GetSuperFPTex, render.GetSuperFPTex2 = render.GetScreenEffectTexture, render.GetScreenEffectTexture, render.GetScreenEffectTexture
function render.GetBloomTex0() return render.GetScreenEffectTexture(0) end
render.GetBloomTex1, render.GetMorphTex0, render.GetMorphTex1 = render.GetBloomTex0, render.GetBloomTex0, render.GetBloomTex0
function render.GetPowerOfTwoTexture() return render.GetScreenEffectTexture(0) end
function render.GetViewSetup()
	local width, height = host.screen_size()
	return {
		origin = EyePos(), angles = EyeAngles(), fov = 90, fov_unscaled = 90, fovviewmodel = 90, x = 0, y = 0, width = width, height = height, aspect = width / height,
		znear = 3, zfar = 32768, znearviewmodel = 3, zfarviewmodel = 32768, subrect = false, bloomtone = false, ortho = nil
	}
end

function render.DrawQuad(a, b, c, d, color)
	color = color or color_white
	host.draw_quad(a[1], a[2], a[3], b[1], b[2], b[3], c[1], c[2], c[3], d[1], d[2], d[3], color.r, color.g, color.b, color.a)
end
function render.DrawQuadEasy(pos, normal, w, h, color, rotation)
	color = color or color_white
	host.draw_facing_quad(pos, normal, w, h, color.r, color.g, color.b, color.a, rotation or 0)
end
function render.DrawBox(pos, angles, mins, maxs, color)
	color = color or color_white
	host.draw_box(pos, angles, mins, maxs, color.r, color.g, color.b, color.a)
end
function render.DrawWireframeBox(pos, angles, mins, maxs, color, writes)
	color = color or color_white
	host.draw_box_lines(pos, angles, mins, maxs, color.r, color.g, color.b, color.a, writes or false)
end
function render.DrawLine(from, to, color, writes)
	color = color or color_white
	host.draw_line_3d(from, to, color.r, color.g, color.b, color.a, writes or false)
end
function render.DrawSphere(pos, radius, longitudes, latitudes, color)
	color = color or color_white
	host.draw_sphere(pos, radius, longitudes, latitudes, color.r, color.g, color.b, color.a)
end
function render.DrawWireframeSphere(pos, radius, longitudes, latitudes, color, writes)
	color = color or color_white
	host.draw_sphere_lines(pos, radius, longitudes, latitudes, color.r, color.g, color.b, color.a, writes or false)
end
function render.DrawSprite(pos, w, h, color)
	color = color or color_white
	host.draw_sprite(pos, w, h, color.r, color.g, color.b, color.a)
end
function render.AddBeam(pos, width, at, color)
	color = color or color_white
	host.add_beam(pos, width, at, color.r, color.g, color.b, color.a)
end
function render.DrawBeam(from, to, width, start, finish, color)
	render.StartBeam(2)
	render.AddBeam(from, width, start or 0, color)
	render.AddBeam(to, width, finish or 1, color)
	render.EndBeam()
end

--- mesh and IMesh

mesh = { UserData = function() end, BoneData = function() end, Specular = function() end, TangentS = function() end, TangentT = function() end }
local IMesh = host.new_kind("IMesh", TYPE_IMESH)
local target_mesh -- nil: it is drawn at once
local px, py, pz, pu, pv, pr, pg, pb, pa, nx, ny, nz = 0, 0, 0, 0, 0, 255, 255, 255, 255, 0, 0, 0
function mesh.Begin(into, kind)
	if isnumber(into) then into, kind = nil, into end
	target_mesh = into
	pu, pv, pr, pg, pb, pa, nx, ny, nz = 0, 0, 255, 255, 255, 255, 0, 0, 0
	host.begin_mesh(kind)
end
function mesh.Position(x, y, z) if y then px, py, pz = x, y, z else px, py, pz = x[1], x[2], x[3] end end
function mesh.Normal(x, y, z) if y then nx, ny, nz = x, y, z else nx, ny, nz = x[1], x[2], x[3] end end
function mesh.Color(r, g, b, a) pr, pg, pb, pa = r, g, b, a or 255 end
function mesh.TexCoord(stage, u, v) if stage == 0 then pu, pv = u, v or 0 end end
function mesh.AdvanceVertex() host.add_vertex(px, py, pz, pu, pv, pr, pg, pb, pa, nx, ny, nz) end
function mesh.VertexCount() return 0 end
function mesh.Quad(a, b, c, d, color)
	color = color or color_white
	pr, pg, pb, pa = color.r, color.g, color.b, color.a
	local normal = (c - a):Cross(b - a):GetNormalized()
	mesh.Normal(normal)
	for i, corner in ipairs { a, b, c, d } do
		mesh.Position(corner)
		mesh.TexCoord(0, (i == 2 or i == 3) and 1 or 0, i > 2 and 1 or 0)
		mesh.AdvanceVertex()
	end
end
function mesh.QuadEasy(pos, normal, w, h, color)
	local angles = normal:Angle()
	local right, up = angles:Right() * (w / 2), angles:Up() * (h / 2)
	mesh.Quad(pos + up + right, pos + up - right, pos - up - right, pos - up + right, color)
end
function mesh.End()
	if target_mesh then
		if target_mesh.id then host.remove_mesh(target_mesh.id) end
		target_mesh.id = host.keep_mesh()
	else host.end_mesh() end
	target_mesh = nil
end

function Mesh() return setmetatable({}, IMesh) end
function IMesh:IsValid() return not self.is_destroyed end
function IMesh:Draw() if self.id then host.draw_mesh(self.id) end end
-- There are no bones in our meshes, they stay as they were made
function IMesh:DrawSkinned() self:Draw() end
function IMesh:Destroy()
	if self.id then host.remove_mesh(self.id) end
	self.id, self.is_destroyed = nil, true
end
function IMesh:BuildFromTriangles(vertices)
	mesh.Begin(self, MATERIAL_TRIANGLES, #vertices / 3)
	for _, vertex in ipairs(vertices) do
		local color, normal = vertex.color or color_white, vertex.normal
		mesh.Position(vertex.pos)
		if normal then mesh.Normal(normal) end
		mesh.Color(color.r, color.g, color.b, color.a)
		mesh.TexCoord(0, vertex.u or 0, vertex.v or 0)
		mesh.AdvanceVertex()
	end
	mesh.End()
end

--- markup: <color=255,0,0,255>, <font=Name>, and lines that are not wider than they may be

markup = {}
local NAMED_COLORS = {
	black = Color(0, 0, 0), white = Color(255, 255, 255), red = Color(255, 0, 0), green = Color(0, 255, 0), blue = Color(0, 0, 255),
	yellow = Color(255, 255, 0), purple = Color(255, 0, 255), cyan = Color(0, 255, 255), grey = Color(128, 128, 128), gray = Color(128, 128, 128),
	ltgrey = Color(192, 192, 192), ltgray = Color(192, 192, 192), dkgrey = Color(64, 64, 64), dkgray = Color(64, 64, 64), orange = Color(255, 127, 0)
}
local function parse_color(text)
	if NAMED_COLORS[text:lower()] then return NAMED_COLORS[text:lower()] end
	local r, g, b, a = text:match("(%d+)%s*,%s*(%d+)%s*,%s*(%d+)%s*,?%s*(%d*)")
	return r and Color(tonumber(r), tonumber(g), tonumber(b), tonumber(a) or 255) or color_white
end
function markup.Escape(text) return (tostring(text):gsub("&", "&amp;"):gsub("<", "&lt;"):gsub(">", "&gt;")) end
function markup.Color(color) return color.r .. "," .. color.g .. "," .. color.b .. "," .. color.a end
local Parsed = {}
Parsed.__index = Parsed
function markup.Parse(text, width_limit)
	local colors, fonts = { color_white }, { "DermaDefault" }
	local lines, line = {}, nil
	local function new_line()
		line = { width = 0, height = 0 }
		lines[#lines + 1] = line
	end
	new_line()
	local function add(part)
		if part == "" then return end
		local font = fonts[#fonts]
		surface.SetFont(font)
		local w, h = surface.GetTextSize(part)
		line[#line + 1] = { text = part, font = font, color = colors[#colors], x = line.width, height = h }
		line.width, line.height = line.width + w, max(line.height, h)
	end
	local function add_words(part)
		for word in part:gmatch("%s*%S*") do
			surface.SetFont(fonts[#fonts])
			if width_limit and line.width > 0 and line.width + surface.GetTextSize(word) > width_limit then
				new_line()
				word = word:gsub("^%s+", "")
			end
			-- A word that is longer than a line goes on in the next one
			while width_limit and word ~= "" and line.width + surface.GetTextSize(word) > width_limit do
				local count = utf8.len(word) or #word
				while count > 1 and line.width + surface.GetTextSize(utf8.sub(word, 1, count)) > width_limit do count = count - 1 end
				add(utf8.sub(word, 1, count))
				word = utf8.sub(word, count + 1)
				if word ~= "" then new_line() end
			end
			add(word)
		end
	end
	for before, tag in (tostring(text) .. "<>"):gmatch("([^<]*)<([^>]*)>") do
		before = before:gsub("&lt;", "<"):gsub("&gt;", ">"):gsub("&amp;", "&"):gsub("\r", "")
		local is_first = true
		for part in (before .. "\n"):gmatch("([^\n]*)\n") do
			if not is_first then
				surface.SetFont(fonts[#fonts])
				if line.height == 0 then line.height = select(2, surface.GetTextSize(" ")) end
				new_line()
			end
			is_first = false
			add_words(part)
		end
		local name, value = tag:match("^(%a+)%s*=%s*(.-)%s*$")
		if name == "color" or name == "colour" then colors[#colors + 1] = parse_color(value)
		elseif name == "font" or name == "face" then fonts[#fonts + 1] = value
		elseif (tag == "/color" or tag == "/colour") and #colors > 1 then colors[#colors] = nil
		elseif (tag == "/font" or tag == "/face") and #fonts > 1 then fonts[#fonts] = nil end
	end
	local parsed = setmetatable({ lines = lines, width = 0, height = 0 }, Parsed)
	for _, item in ipairs(lines) do
		item.y = parsed.height
		parsed.width, parsed.height = max(parsed.width, item.width), parsed.height + item.height
	end
	return parsed
end
function Parsed:GetWidth() return self.width end
function Parsed:GetHeight() return self.height end
Parsed.GetMaxWidth = Parsed.GetWidth
function Parsed:Size() return self.width, self.height end
function Parsed:Draw(x, y, xalign, yalign, alpha, text_align)
	x, y = align(x, y, self.width, self.height, xalign, yalign)
	for _, line in ipairs(self.lines) do
		local left = x
		if text_align == TEXT_ALIGN_CENTER then left = x + (self.width - line.width) / 2 elseif text_align == TEXT_ALIGN_RIGHT then left = x + self.width - line.width end
		for _, part in ipairs(line) do
			surface.SetFont(part.font)
			surface.SetTextColor(part.color.r, part.color.g, part.color.b, alpha or part.color.a)
			surface.SetTextPos(left + part.x, y + line.y + line.height - part.height)
			surface.DrawText(part.text)
		end
	end
end
`,na=String.raw`
local host = ...
local DISSOLVE_TIME = 2 -- seconds
local pairs, ipairs, setmetatable, tostring = pairs, ipairs, setmetatable, tostring
local Vector, Angle = Vector, Angle

local index_of = setmetatable({}, { __mode = "k" }) -- entity -> its number, only as long as it exists
local fields_of = setmetatable({}, { __mode = "k" }) -- entity -> its own table
local by_index = {} -- number -> entity

-- Fields that are read from the world, as the ports of wire.js: name -> function that gets the number of the entity
host.live_fields = {}
host.fixed_fields = {} -- of those the ones that no script can replace for an entity, a set of names
local index_by_fields = setmetatable({}, { __mode = "k" })
local FIELDS = {
	__index = function(fields, key)
		local read = host.live_fields[key]
		if read then return read(index_by_fields[fields]) end
	end
}
function host.get_fields(ent) return fields_of[ent] end

local function id(ent, level)
	local index = index_of[ent]
	if index == nil then error("Tried to use a NULL entity!", (level or 2) + 1) end
	return index
end

host.id = id

--- The classes. Entity has the methods, the others have more of them

local E = host.new_kind("Entity", TYPE_ENTITY)
local function is_same_null(a, b) return index_of[a] == nil and index_of[b] == nil end
local function entity_kind(name)
	local meta = name == "Entity" and E or host.new_kind(name, TYPE_ENTITY)
	meta.__eq = is_same_null
	function meta:__tostring()
		local index = index_of[self]
		return index and host.entity_name(index) or "[NULL Entity]"
	end
	function meta:__index(key)
		local value = meta[key]
		if value == nil then value = E[key] end
		if value ~= nil then return value end
		local fields = fields_of[self]
		if fields then return fields[key] end
	end
	function meta:__newindex(key, value)
		local fields = fields_of[self]
		if not fields then error("Tried to use a NULL entity!", 2) end
		if host.fixed_fields[key] then return end
		fields[key] = value
	end
	return meta
end
entity_kind("Entity")
local P, W, VH = entity_kind("Player"), entity_kind("Weapon"), entity_kind("Vehicle")
entity_kind("NPC")
entity_kind("NextBot")

NULL = setmetatable({}, E)

local function get_entity(index)
	local ent = by_index[index]
	if ent then return ent end
	local kind = host.entity_kind(index)
	if not kind then return NULL end
	ent = setmetatable({}, FindMetaTable(kind))
	local fields = setmetatable({}, FIELDS)
	index_by_fields[fields] = index
	index_of[ent], fields_of[ent], by_index[index] = index, fields, ent
	return ent
end
--- Entities that only a client knows have negative numbers, which scripts never see
function Entity(index) return isnumber(index) and index < 0 and NULL or get_entity(index) end
local Entity = get_entity

local function to_list(indices)
	local list = {}
	for i, index in ipairs(indices) do list[i] = Entity(index) end
	return list
end
local function to_entity(index) return index and Entity(index) or NULL end
host.to_entity = to_entity

--- Gives a class functions that always return the same
local function constants(meta, values)
	for name, value in pairs(values) do meta[name] = function() return value end end
end
--- ... functions that do nothing, because nobody would see it
local function silent(meta, names)
	for name in names:gmatch("%S+") do meta[name] = function() end end
end
--- ... functions that cannot work
local function unsupported(meta, class, names)
	for name in names:gmatch("%S+") do
		meta[name] = function() error(class .. ":" .. name .. "() is not supported here", 2) end
	end
end

--- Entity: what it is

local constraint_ids = setmetatable({}, { __mode = "k" }) -- see below, scripts take this function for them too
function E:IsValid()
	local index = index_of[self]
	if index then return index ~= 0 end
	return constraint_ids[self] ~= nil and host.has_constraint(constraint_ids[self])
end
function E:IsWorld() return index_of[self] == 0 end
function E:EntIndex() return math.max(index_of[self] or 0, -1) end
function E:GetTable() return fields_of[self] end
function E:IsPlayer() return debug.getmetatable(self) == P end
function E:IsWeapon() return debug.getmetatable(self) == W end
function E:IsVehicle() return debug.getmetatable(self) == VH end
function E:IsNPC() return debug.getmetatable(self) == FindMetaTable("NPC") end
function E:IsNextBot() return debug.getmetatable(self) == FindMetaTable("NextBot") end

local function getter(field, default)
	return function(self)
		local value = host.get_field(id(self), field)
		if value == nil then return default end
		return value
	end
end
local function setter(field) return function(self, value) host.set_field(id(self), field, value) end end
E.GetClass, E.GetModel = getter("className"), getter("model", "")
E.GetCreationID, E.GetCreationTime = getter("creationId"), getter("createdAt")
E.Health, E.SetHealth, E.GetMaxHealth, E.SetMaxHealth = getter("health"), setter("health"), getter("maxHealth"), setter("maxHealth")
E.GetMaterial, E.SetMaterial = getter("material"), function(self, material) host.set_field(id(self), "material", material or "") end
E.GetSkin, E.SetSkin, E.SkinCount = getter("skin"), setter("skin"), getter("skinCount")
E.GetNoDraw, E.SetNoDraw = getter("noDraw"), setter("noDraw")
E.GetCollisionGroup, E.SetCollisionGroup = getter("collisionGroup"), setter("collisionGroup")
E.GetSolid, E.SetSolid = getter("solid"), setter("solid")
E.IsOnFire = getter("onFire")
function E:SetModel(model) host.set_model(id(self), model) end
function E:GetName() return host.get_field(id(self), "name") end
function E:SetNotSolid(is_not_solid) self:SetSolid(is_not_solid and SOLID_NONE or SOLID_VPHYSICS) end
function E:IsSolid() return self:GetSolid() ~= SOLID_NONE end
function E:GetSolidFlags() return self:IsSolid() and 0 or FSOLID_NOT_SOLID end
function E:Ignite(seconds)
	local index = id(self)
	host.set_field(index, "onFire", true)
	timer.Create("extinguish " .. index, seconds or 5, 1, function() if self:IsValid() then self:Extinguish() end end)
end
function E:Extinguish()
	local index = id(self)
	host.set_field(index, "onFire", false)
	timer.Remove("extinguish " .. index)
end
function E:GetMoveType() return host.move_type(id(self)) end
E.SetMoveType = setter("moveType") -- only of what has no physics
function E:SetKeyValue(key, value) host.set_slot(id(self), "keyValues", tostring(key), tostring(value)) end
function E:IsOnGround() return host.is_on_ground(id(self)) end
E.OnGround = E.IsOnGround
function E:IsScripted() return self.ENT ~= nil end
function E:IsEffectActive(effect) return bit.band(host.get_field(id(self), "effects"), effect) ~= 0 end
function E:IsConstraint() return false end
function E:SetCreator(ply) host.set_owner(id(self), index_of[ply]) end
function E:GetCreator() return to_entity(host.get_owner(id(self))) end
function E:GetOwner() id(self) return NULL end
function E:SetOwner() id(self) end
function E:Alive() return host.is_alive(id(self)) end
function E:Remove() host.remove_entity(id(self)) end
function E:Use(activator, caller, use_type, value)
	local index, use = id(self), fields_of[self].Use
	if isentity(activator) and activator:IsPlayer() then host.use_entity(index, index_of[activator]) -- it comes back as entity_used()
	elseif use then use(self, activator, caller or activator, use_type or USE_ON, value or 0) end
end
function host.entity_used(ply_index, index)
	local ply, ent = Entity(ply_index), Entity(index)
	if hook.Run("PlayerUse", ply, ent) == false then return end
	local use = fields_of[ent] and fields_of[ent].Use
	if use then use(ent, ply, ply, USE_ON, 1) end
end
function E:GetColor4Part() return host.get_color(id(self)) end
function E:GetColor() return Color(host.get_color(id(self))) end
function E:SetColor4Part(r, g, b, a) host.set_color(id(self), r, g, b, a) end
function E:SetColor(color) host.set_color(id(self), color.r, color.g, color.b, color.a) end
function E:GetSubMaterial(index) return host.get_slot(id(self), "subMaterials", index or 0) or "" end
function E:SetSubMaterial(index, material)
	if index == nil then host.clear_slots(id(self), "subMaterials") else host.set_slot(id(self), "subMaterials", index, material) end
end
function E:GetBodygroup(index) return host.get_slot(id(self), "bodygroups", index) or 0 end
function E:SetBodygroup(index, value) host.set_slot(id(self), "bodygroups", index, value) end

--- Entity: where it is

local function get_vector(field) return function(self) return Vector(host.get_triple(id(self), field)) end end
local function get_angle(field) return function(self) return Angle(host.get_triple(id(self), field)) end end
local function set_triple(field) return function(self, value) host.set_triple(id(self), field, value[1], value[2], value[3]) end end
E.GetPos, E.SetPos, E.GetAngles, E.SetAngles = get_vector("pos"), set_triple("pos"), get_angle("angles"), set_triple("angles")
E.GetVelocity, E.SetLocalVelocity, E.GetAbsVelocity = get_vector("vel"), set_triple("vel"), get_vector("vel")
function E:SetVelocity(velocity)
	-- The engine adds it for players
	self:SetLocalVelocity(self:IsPlayer() and self:GetVelocity() + velocity or velocity)
end
function E:SetLocalAngularVelocity(velocity) host.set_triple(id(self), "angVel", velocity[1], velocity[2], velocity[3]) end
E.OBBMins, E.OBBMaxs = get_vector("boundsMin"), get_vector("boundsMax")
function E:OBBCenter() return (self:OBBMins() + self:OBBMaxs()) / 2 end
function E:GetCollisionBounds() return self:OBBMins(), self:OBBMaxs() end
E.GetModelBounds, E.GetModelRenderBounds, E.GetRenderBounds = E.GetCollisionBounds, E.GetCollisionBounds, E.GetCollisionBounds
function E:SetCollisionBounds(low, high)
	host.set_triple(id(self), "boundsMin", low[1], low[2], low[3])
	host.set_triple(id(self), "boundsMax", high[1], high[2], high[3])
end
function E:BoundingRadius() return (self:OBBMaxs() - self:OBBMins()):Length() / 2 end
E.GetModelRadius = E.BoundingRadius
function E:WorldSpaceCenter() return self:LocalToWorld(self:OBBCenter()) end
function E:GetForward() return self:GetAngles():Forward() end
function E:GetRight() return self:GetAngles():Right() end
function E:GetUp() return self:GetAngles():Up() end
function E:LocalToWorld(pos) return (LocalToWorld(pos, angle_zero, self:GetPos(), self:GetAngles())) end
function E:WorldToLocal(pos) return (WorldToLocal(pos, angle_zero, self:GetPos(), self:GetAngles())) end
function E:LocalToWorldAngles(angles) return (select(2, LocalToWorld(vector_origin, angles, self:GetPos(), self:GetAngles()))) end
function E:WorldToLocalAngles(angles) return (select(2, WorldToLocal(vector_origin, angles, self:GetPos(), self:GetAngles()))) end
function E:GetWorldTransformMatrix()
	local matrix = Matrix()
	matrix:SetAngles(self:GetAngles())
	matrix:SetTranslation(self:GetPos())
	return matrix
end
function E:NearestPoint(pos)
	local point, low, high = self:WorldToLocal(pos), self:OBBMins(), self:OBBMaxs()
	for i = 1, 3 do point[i] = math.Clamp(point[i], low[i], high[i]) end
	return self:LocalToWorld(point)
end
function E:EyePos() return self:IsPlayer() and Vector(host.get_triple(id(self), "eyePos")) or self:GetPos() end
function E:EyeAngles() return self:IsPlayer() and Angle(host.get_triple(id(self), "eyeAngles")) or self:GetAngles() end

vector_origin, vector_up, angle_zero = Vector(), Vector(0, 0, 1), Angle()
color_white, color_black, color_transparent = Color(255, 255, 255), Color(0, 0, 0), Color(255, 255, 255, 0)

--- The box around a box that is turned as the entity
local function world_box(self, low, high, origin)
	local angles, mins, maxs = self:GetAngles(), nil, nil
	for corner = 0, 7 do
		local pos = Vector(corner % 2 == 0 and low[1] or high[1], corner % 4 < 2 and low[2] or high[2], corner < 4 and low[3] or high[3])
		pos:Rotate(angles)
		pos:Add(origin)
		mins, maxs = mins or Vector(pos), maxs or Vector(pos)
		for i = 1, 3 do mins[i], maxs[i] = math.min(mins[i], pos[i]), math.max(maxs[i], pos[i]) end
	end
	return mins, maxs
end
function E:GetRotatedAABB(low, high) return world_box(self, low, high, vector_origin) end
function E:WorldSpaceAABB() return world_box(self, self:OBBMins(), self:OBBMaxs(), self:GetPos()) end

function E:GetParent() return to_entity(host.get_parent(id(self))) end
E.GetMoveParent = E.GetParent
function E:SetParent(parent) host.set_parent(id(self), index_of[parent]) end
function E:GetChildren()
	local children = {}
	for _, child in ipairs(to_list(host.get_children(id(self)))) do children[index_of[child]] = child end
	return children
end
function E:GetLocalPos()
	local parent = self:GetParent()
	return parent:IsValid() and parent:WorldToLocal(self:GetPos()) or self:GetPos()
end
function E:GetLocalAngles()
	local parent = self:GetParent()
	return parent:IsValid() and parent:WorldToLocalAngles(self:GetAngles()) or self:GetAngles()
end
function E:SetLocalPos(pos)
	local parent = self:GetParent()
	self:SetPos(parent:IsValid() and parent:LocalToWorld(pos) or pos)
end
function E:SetLocalAngles(angles)
	local parent = self:GetParent()
	self:SetAngles(parent:IsValid() and parent:LocalToWorldAngles(angles) or angles)
end

--- Entity: sounds, and callbacks that nothing calls yet

function E:EmitSound(path, level, pitch, volume) host.emit_sound(id(self), path, level or 75, pitch or 100, volume or 1) end
function E:StopSound(path) host.stop_emitted(id(self), path) end
function E:AddCallback() id(self) return 1 end

--- Entity: values that both sides know: the server tells the client every change

local shared_of = setmetatable({}, { __mode = "k" }) -- entity -> key -> value
local function shared(ent)
	id(ent, 3)
	shared_of[ent] = shared_of[ent] or {}
	return shared_of[ent]
end
local SHARE = "outwire_shared"
local function is_same(a, b) return a == b and TypeID(a) == TypeID(b) end
--- An index of -1 is the game itself
local function share(index, key, value)
	if not SERVER or not net.WriteVars[TypeID(value)] then return end
	host.send_apart(function()
		net.Start(SHARE)
		net.WriteInt(index, 16)
		net.WriteString(key)
		net.WriteType(value)
		net.Broadcast()
	end)
end
local globals = {}
util.AddNetworkString(SHARE)
local notified = setmetatable({}, { __mode = "k" }) -- entity -> name of a NetworkVar() -> functions that hear of its changes
local function notify(ent, name, old, value)
	for _, fn in ipairs(notified[ent] and notified[ent][name] or {}) do ProtectedCall(fn, ent, name, old, value) end
end
if CLIENT then
	net.Receive(SHARE, function()
		local index, key, value = net.ReadInt(16), net.ReadString(), net.ReadType()
		if index < 0 then globals[key] = value return end
		local ent = Entity(index)
		if not index_of[ent] then return end
		local name = key:match("^DT%a+:(.*)$")
		if name and notified[ent] then notify(ent, name, ent["Get" .. name](ent), value) end
		shared(ent)[key] = value
	end)
end
local SHARED_TYPES = {
	Int = 0, Float = 0, Bool = false, String = "", Entity = function() return NULL end, Vector = function() return Vector() end,
	Angle = function() return Angle() end
}
for name, default in pairs(SHARED_TYPES) do
	local function read(prefix)
		return function(self, key, other)
			local value = shared(self)[prefix .. name .. ":" .. key]
			if value ~= nil then return value end
			if other ~= nil then return other end
			return isfunction(default) and default() or default
		end
	end
	local function write(prefix)
		return function(self, key, value)
			local values = shared(self)
			key = prefix .. name .. ":" .. key
			if is_same(values[key], value) then return end
			-- Vectors and angles can be changed by who has given them
			values[key] = isvector(value) and Vector(value) or isangle(value) and Angle(value) or value
			share(index_of[self], key, value)
		end
	end
	E["GetDT" .. name], E["SetDT" .. name] = read("DT"), write("DT")
	E["GetNW" .. name], E["SetNW" .. name] = read("NW"), write("NW")
	E["GetNW2" .. name], E["SetNW2" .. name] = read("NW2"), write("NW2")
	-- Those of the game itself
	local function read_global(key, other)
		key = name .. ":" .. key
		if globals[key] ~= nil then return globals[key] end
		if other ~= nil then return other end
		return isfunction(default) and default() or default
	end
	local function write_global(key, value)
		key = name .. ":" .. key
		if is_same(globals[key], value) then return end
		globals[key] = value
		share(-1, key, value)
	end
	_G["GetGlobal" .. name], _G["SetGlobal" .. name] = read_global, write_global
	_G["GetGlobal2" .. name], _G["SetGlobal2" .. name] = read_global, write_global
end
function E:GetNWVarTable()
	local values = {}
	for key, value in pairs(shared(self)) do
		local name = key:match("^NW%u%l+:(.*)$")
		if name then values[name] = value end
	end
	return values
end
--- self:NetworkVar("Int", 0, "Name"), the number can be left out
function E:NetworkVar(kind, slot, name)
	if isstring(slot) then name = slot end
	self["Get" .. name] = function(ent) return E["GetDT" .. kind](ent, name) end
	self["Set" .. name] = function(ent, value) E["SetDT" .. kind](ent, name, value) end
end
--- Calls fn(entity, name, old value, new value) before a value is set
function E:NetworkVarNotify(name, fn)
	notified[self] = notified[self] or {}
	local functions = notified[self][name]
	if functions then functions[#functions + 1] = fn return end
	notified[self][name] = { fn }
	local get, set = self["Get" .. name], self["Set" .. name]
	self["Set" .. name] = function(ent, value)
		notify(ent, name, get(ent), value)
		return set(ent, value)
	end
end
function E:GetVar(key, default)
	local value = fields_of[self] and fields_of[self][key]
	if value == nil then return default end
	return value
end

--- Entity: what is only remembered, because nothing falls or is drawn here

local function remembered(name, default)
	local key = "outwire_" .. name
	E["Get" .. name] = function(self)
		local value = shared(self)[key]
		if value == nil then return default end
		return value
	end
	E["Set" .. name] = function(self, value) shared(self)[key] = value end
end
remembered("Friction", 1)
remembered("Elasticity", 1)
remembered("Cycle", 0)
remembered("RenderFX", 0)
remembered("RenderMode", RENDERMODE_NORMAL)
remembered("UnFreezable", false)
remembered("Persistent", false)
function E:GetEffects() return host.get_field(id(self), "effects") end
function E:AddEffects(flags) host.set_field(id(self), "effects", bit.bor(self:GetEffects(), flags)) end
function E:RemoveEffects(flags) host.set_field(id(self), "effects", bit.band(self:GetEffects(), bit.bnot(flags))) end

--- Entity: what our world does not have

constants(E, {
	GetBoneCount = 0, GetFlexNum = 0, GetFlexScale = 1, GetFlexWeight = 0, HasFlexManipulatior = false, HasFlexManipulator = false, IsRagdoll = false, GetBodygroupCount = 1, GetBodygroupName = "",
	FindBodygroupByName = -1, GetNumPoseParameters = 0, GetPoseParameter = 0, GetPoseParameterName = "", LookupPoseParameter = -1, GetSequence = 0,
	GetSequenceCount = 0, GetSequenceName = "Unknown", GetSequenceActivity = -1, LookupSequence = -1, SequenceDuration = 0, IsSequenceFinished = true,
	GetBoneName = "__INVALIDBONE__", GetBoneParent = -1, GetManipulateBoneJiggle = 0, TranslateBoneToPhysBone = -1, TranslatePhysBoneToBone = -1,
	GetHitBoxCount = 0, GetHitboxSetCount = 0, GetHitBoxHitGroup = 0, GetHitboxSet = 0, GetBrushPlaneCount = 0, LookupAttachment = 0,
	GetParentAttachment = 0, GetGravity = 1, GetModelContents = CONTENTS_SOLID, GetModelScale = 1,
	GetRenderGroup = RENDERGROUP_OPAQUE, IsDormant = false,
	IsPlayerHolding = false, MapCreationID = -1, TestPVS = true, WaterLevel = 0
})
for name in ("GetAttachments GetBodyGroups GetMaterials GetSaveTable GetSequenceList"):gmatch("%S+") do E[name] = function() return {} end end
function E:GetGroundEntity() return self:IsOnGround() and Entity(0) or NULL end
function E:GetManipulateBoneAngles() return Angle() end
function E:GetManipulateBonePosition() return Vector() end
function E:GetManipulateBoneScale() return Vector(1, 1, 1) end
function E:GetPoseParameterRange() return 0, 0 end
function E:GetFlexBounds() return 0, 0 end
function E:GetBonePosition() return self:GetPos(), self:GetAngles() end
-- These give nil or nothing
silent(E, "GetAttachment GetBoneMatrix GetBrushPlane GetBrushSurfaces GetFlexIDByName GetFlexName GetHitBoxBone GetHitBoxBounds GetInternalVariable "
	.. "GetSequenceInfo LookupBone AddEFlags RemoveCallback SetUseType PhysicsInit PhysicsInitSphere PhysicsDestroy "
	.. "DrawModel DrawShadow SetupBones SetRenderBounds SetIK SetLOD SetLightingOriginEntity SetPreventTransmit "
	.. "EnableMatrix DisableMatrix PhysWake ResetSequence SetPlaybackRate ClearPoseParameters Activate "
	.. "SetEyeTarget SetFlexScale SetFlexWeight SetPoseParameter SetGravity "
	.. "ManipulateBoneAngles ManipulateBoneJiggle ManipulateBonePosition ManipulateBoneScale SetBoneMatrix RemoveInternalConstraint SetNetworkOrigin")
unsupported(E, "Entity", "SetModelScale")
function E:GetSequenceGroundSpeed() return 0 end
function E:GetParentPhysNum() return -1 end
--- There is only the entity itself to follow
function E:FollowBone(parent) self:SetParent(parent) end
--- Inputs of entities, as maps use them
function E:Fire(name)
	name = name:lower()
	if name == "break" or name == "kill" then self:Remove()
	elseif name == "lock" or name == "unlock" then host.set_field(id(self), "isLocked", name == "lock") end
end
function E:Dissolve()
	id(self)
	timer.Simple(DISSOLVE_TIME, function() if self:IsValid() then self:Remove() end end)
end

--- Functions of scripts for the time when an entity is removed: name -> { function, arguments }
local removal_calls = setmetatable({}, { __mode = "k" })
function E:CallOnRemove(name, fn, ...)
	id(self)
	removal_calls[self] = removal_calls[self] or {}
	removal_calls[self][name] = { fn, { n = select("#", ...), ... } }
end
function E:RemoveCallOnRemove(name)
	if removal_calls[self] then removal_calls[self][name] = nil end
end
--- Entities and constraints that go together with this one
local gone_with = setmetatable({}, { __mode = "k" })
function E:DeleteOnRemove(other)
	id(self)
	gone_with[self] = gone_with[self] or {}
	gone_with[self][other] = true
end
--- Runs all of it, for an entity or a constraint
local function finish_removal(gone)
	local calls, others = removal_calls[gone] or {}, gone_with[gone] or {}
	removal_calls[gone], gone_with[gone] = nil, nil
	for _, call in pairs(calls) do ProtectedCall(call[1], gone, unpack(call[2], 1, call[2].n)) end
	for other in pairs(others) do if other:IsValid() then other:Remove() end end
end

--- PhysObj: its entity moves without an engine, so a force changes its speed at once

local Ph = host.new_kind("PhysObj", TYPE_PHYSOBJ)
local physics, entity_of = setmetatable({}, { __mode = "k" }), setmetatable({}, { __mode = "k" })
local NO_PHYSICS = setmetatable({}, Ph)

function E:GetPhysicsObject()
	if not host.has_physics(id(self)) then return NO_PHYSICS end
	local phys = physics[self]
	if not phys then
		phys = setmetatable({}, Ph)
		physics[self], entity_of[phys] = phys, self
	end
	return phys
end
function E:GetPhysicsObjectNum(number) return number == 0 and self:GetPhysicsObject() or NO_PHYSICS end
function E:GetPhysicsObjectCount() return host.has_physics(id(self)) and 1 or 0 end

local function pid(phys)
	local ent = entity_of[phys]
	if not (ent and index_of[ent]) then error("Tried to use a NULL physics object!", 3) end
	return index_of[ent]
end
function Ph:IsValid() local ent = entity_of[self] return ent ~= nil and index_of[ent] ~= nil end
function Ph:GetIndex() pid(self) return 0 end
function Ph:GetEntity() return entity_of[self] or NULL end
function Ph:__tostring() return self:IsValid() and "PhysObj [" .. tostring(entity_of[self]) .. "]" or "[NULL PhysObj]" end
for _, name in ipairs { "GetPos", "SetPos", "GetAngles", "SetAngles", "LocalToWorld", "WorldToLocal", "GetVelocity" } do
	Ph[name] = function(self, ...) pid(self) return E[name](entity_of[self], ...) end
end
function Ph:GetPositionMatrix() pid(self) return entity_of[self]:GetWorldTransformMatrix() end
function Ph:LocalToWorldVector(axis) local v = Vector(axis) v:Rotate(self:GetAngles()) return v end
function Ph:WorldToLocalVector(axis) pid(self) return (WorldToLocal(axis, angle_zero, vector_origin, self:GetAngles())) end
function Ph:GetMass() return host.get_field(pid(self), "mass") end
function Ph:SetMass(mass) host.set_mass(pid(self), mass) end
function Ph:GetMassCenter() pid(self) return entity_of[self]:OBBCenter() end
function Ph:GetAABB() pid(self) return entity_of[self]:GetCollisionBounds() end
function Ph:GetInertia() return Vector(host.get_inertia(pid(self))) end
function Ph:SetInertia(inertia) host.set_inertia(pid(self), inertia[1], inertia[2], inertia[3]) end
function Ph:GetInvInertia()
	local inertia = self:GetInertia()
	return Vector(1 / inertia[1], 1 / inertia[2], 1 / inertia[3])
end
function Ph:GetVolume()
	local size = entity_of[self]:OBBMaxs() - entity_of[self]:OBBMins()
	return size[1] * size[2] * size[3]
end
function Ph:GetSurfaceArea()
	local size = entity_of[self]:OBBMaxs() - entity_of[self]:OBBMins()
	return 2 * (size[1] * size[2] + size[1] * size[3] + size[2] * size[3])
end
function Ph:IsMoveable() return not host.get_field(pid(self), "frozen") end
Ph.IsMotionEnabled = Ph.IsMoveable
function Ph:EnableMotion(enabled) host.set_frozen(pid(self), not enabled) end
function Ph:IsGravityEnabled() return host.get_field(pid(self), "gravity") end
function Ph:EnableGravity(enabled) host.set_field(pid(self), "gravity", enabled) end
function Ph:SetVelocity(velocity)
	if self:IsMoveable() then host.set_triple(pid(self), "vel", velocity[1], velocity[2], velocity[3]) end
end
Ph.SetVelocityInstantaneous = Ph.SetVelocity
function Ph:AddVelocity(velocity) self:SetVelocity(self:GetVelocity() + velocity) end
function Ph:GetAngleVelocity() return Vector(host.get_angle_velocity(pid(self))) end
function Ph:SetAngleVelocity(velocity) host.set_angle_velocity(pid(self), velocity[1], velocity[2], velocity[3]) end
Ph.SetAngleVelocityInstantaneous = Ph.SetAngleVelocity
function Ph:AddAngleVelocity(velocity) self:SetAngleVelocity(self:GetAngleVelocity() + velocity) end
function Ph:GetVelocityAtPoint(pos)
	local spin = self:LocalToWorldVector(self:GetAngleVelocity()) * (math.pi / 180)
	return self:GetVelocity() + spin:Cross(pos - self:LocalToWorld(self:GetMassCenter()))
end
function Ph:ApplyForceCenter(force) self:AddVelocity(force / self:GetMass()) end
--- What a push at a place does to the speed, and to the turning in degrees per second around the axes of the entity
function Ph:CalculateVelocityOffset(impulse, pos)
	local torque = self:WorldToLocalVector((pos - self:LocalToWorld(self:GetMassCenter())):Cross(impulse))
	return impulse / self:GetMass(), torque * 0.0254 ^ 2 / self:GetInertia() * (180 / math.pi)
end
function Ph:CalculateForceOffset(impulse, pos)
	return Vector(impulse), (pos - self:LocalToWorld(self:GetMassCenter())):Cross(impulse)
end
function Ph:ApplyForceOffset(force, pos)
	local velocity, turning = self:CalculateVelocityOffset(force, pos)
	self:AddVelocity(velocity)
	self:AddAngleVelocity(turning)
end
function Ph:ApplyTorqueCenter(torque) self:AddAngleVelocity(self:WorldToLocalVector(torque) / self:GetInertia()) end
constants(Ph, { IsAsleep = false, IsPenetrating = false, IsDragEnabled = false, HasGameFlag = false })
function Ph:GetDamping() return 0, 0 end
function Ph:GetStress() return 0, 0 end
for name in ("GetFrictionSnapshot GetMesh GetMeshConvexes"):gmatch("%S+") do Ph[name] = function() return {} end end
silent(Ph, "EnableCollisions AddGameFlag ClearGameFlag EnableDrag SetAngleDragCoefficient SetBuoyancyRatio SetContents SetDamping SetDragCoefficient Sleep Wake")
function Ph:GetMaterial() pid(self) return shared(entity_of[self]).physical_material or "default" end
function Ph:SetMaterial(material) pid(self) shared(entity_of[self]).physical_material = material end
unsupported(Ph, "PhysObj", "AlignAngles")
host.new_kind("SurfaceInfo", TYPE_SURFACEINFO)

--- Player

P.Nick, P.Name, P.GetName = getter("name"), getter("name"), getter("name")
P.SteamID, P.SteamID64, P.OwnerSteamID64 = getter("steamId"), getter("steamId64"), getter("steamId64")
P.AccountID, P.UserID, P.Team, P.SetTeam = getter("accountId"), getter("userId"), getter("team"), function(self, team) host.set_team(id(self), team) end
P.GetUserGroup, P.IsSuperAdmin, P.IsBot = getter("userGroup"), getter("superAdmin"), getter("bot")
function P:UniqueID() return util.CRC("gm_" .. self:SteamID() .. "_gm") end
function P:IsAdmin() return host.get_field(id(self), "admin") or self:IsSuperAdmin() end
function P:IsUserGroup(group) return self:GetUserGroup() == group end
P.Armor, P.SetArmor, P.Frags, P.Deaths, P.Ping = getter("armor"), setter("armor"), getter("frags"), getter("deaths"), getter("ping")
P.HasGodMode, P.Crouching, P.FlashlightIsOn = getter("godMode"), getter("crouching"), getter("flashlight")
P.IsSpeaking, P.IsTyping, P.InVehicle = getter("speaking"), getter("typing"), getter("inVehicle")
function P:TimeConnected() return host.time_connected(id(self)) end
function P:GetVehicle() return to_entity(host.get_vehicle(id(self))) end
function P:GetShootPos() return self:EyePos() end
function P:GetAimVector() return self:EyeAngles():Forward() end
function P:SetEyeAngles(angles) host.set_triple(id(self), "eyeAngles", angles[1], angles[2], angles[3]) end
function P:GetEyeTrace()
	local start = self:EyePos()
	return util.TraceLine { start = start, endpos = start + self:GetAimVector() * 32768, filter = self }
end
P.GetEyeTraceNoCursor = P.GetEyeTrace
function P:KeyDown(key) return bit.band(host.held_keys(id(self)), key) ~= 0 end
function P:IsSprinting() return self:KeyDown(IN_SPEED) end
function P:IsWalking() return self:KeyDown(IN_WALK) end
function P:Kill() host.kill_player(id(self)) end
function P:Say(text, is_team) host.say(id(self), text, is_team) end
function P:PrintMessage(kind, text)
	if kind == HUD_PRINTCONSOLE or kind == HUD_PRINTNOTIFY then host.write(text:sub(-1) == "\n" and text or text .. "\n")
	else host.show_text(id(self), kind == HUD_PRINTCENTER and "center" or "chat", text) end
end
function P:ChatPrint(text) self:PrintMessage(HUD_PRINTTALK, text) end
function P:ConCommand(command) host.console_line(command) end
function P:GetInfo(name) return GetConVarString(name) end
function P:GetInfoNum(name, default)
	return cvars.Number(name, default)
end
-- There are no limits but those of the addons, and nobody cleans up
function P:CheckLimit() return true end
function P:AddCount() end
function P:AddCleanup() end
constants(P, {
	GetFOV = 90, GetSuitPower = 100, GetMaxArmor = 100, IsSuitEquipped = true, IsConnected = true, IsTimingOut = false, GetTimeoutSeconds = 0,
	PacketLoss = 0, IsFrozen = false, IsMuted = false, IsPlayingTaunt = false, LastHitGroup = 0, VoiceVolume = 0, GetFriendStatus = "none",
	KeyDownLast = false, KeyPressed = false, KeyReleased = false, GetAmmoCount = 0, ShouldDrawLocalPlayer = false,
	GetWalkSpeed = 200, GetRunSpeed = 400, GetMaxSpeed = 400, GetSlowWalkSpeed = 100, GetCrouchedWalkSpeed = 0.3, GetLadderClimbSpeed = 200,
	GetJumpPower = 200, GetStepSize = 18, GetDuckSpeed = 0.1, GetUnDuckSpeed = 0.1
})
for name in ("GetActiveWeapon GetWeapon GetEntityInUse GetRagdollEntity GetViewModel"):gmatch("%S+") do P[name] = function() return NULL end end
function P:GetViewEntity() return self end
function P:GetWeapons() return {} end
function P:GetViewPunchAngles() return Angle() end
function P:GetPlayerColor() return Vector(0.24, 0.34, 0.41) end
function P:GetWeaponColor() return Vector(0.3, 1.8, 2.1) end
function P:GetHull() return Vector(-16, -16, 0), Vector(16, 16, 72) end
function P:GetHullDuck() return Vector(-16, -16, 0), Vector(16, 16, 36) end
silent(P, "AnimResetGestureSlot AnimRestartGesture AnimSetGestureWeight SetViewEntity SetWeaponColor StripAmmo StripWeapon StripWeapons")
unsupported(P, "Player", "DropNamedWeapon DropWeapon EquipSuit RemoveSuit Give SetAmmo SetMaxArmor SetSuitPower SetWalkSpeed "
	.. "SetRunSpeed SetMaxSpeed SetSlowWalkSpeed SetCrouchedWalkSpeed SetLadderClimbSpeed SetJumpPower SetStepSize SetDuckSpeed SetUnDuckSpeed")

function P:EnterVehicle(seat) host.enter_vehicle(id(self), id(seat)) end
function P:ExitVehicle() host.leave_vehicle(id(self)) end

-- There are no weapons. Vehicles are seats, and the place of a player does not change in them
constants(W, {
	Clip1 = -1, Clip2 = -1, GetMaxClip1 = -1, GetMaxClip2 = -1, GetActivity = 0, GetHoldType = "normal", GetNextPrimaryFire = 0, GetNextSecondaryFire = 0,
	GetPrimaryAmmoType = -1, GetSecondaryAmmoType = -1, GetPrintName = "", GetWeaponViewModel = "", GetWeaponWorldModel = "", LastShootTime = 0,
	IsCarriedByLocalPlayer = false, IsWeaponVisible = false
})
constants(VH, { GetCameraDistance = 0, GetHLSpeed = 0, GetSpeed = 0, GetThirdPersonMode = false })
function VH:GetDriver() return to_entity(host.get_driver(id(self))) end
function VH:GetPassenger(seat) return seat == 0 and self:GetDriver() or NULL end
function VH:GetVehicleViewPosition() return self:GetPos(), self:GetAngles(), 90 end
function VH:SetVehicleClass(name) shared(self).vehicle_class = name end
function VH:GetVehicleClass() return shared(self).vehicle_class or "" end
silent(VH, "CheckExitPoint SetCameraDistance SetThirdPersonMode SetVehicleEntryAnim")

--- Lists of them

player = {}
function player.GetAll() return to_list(host.list_players(false)) end
function player.GetHumans() return to_list(host.list_players(true)) end
function player.GetBots()
	local bots = player.GetAll()
	for i = #bots, 1, -1 do if not bots[i]:IsBot() then table.remove(bots, i) end end
	return bots
end
function player.GetCount() return #host.list_players(false) end
function player.Iterator() return ipairs(player.GetAll()) end
local function find_player(method)
	return function(value)
		for _, ply in ipairs(player.GetAll()) do if ply[method](ply) == value then return ply end end
		return false
	end
end
player.GetBySteamID, player.GetBySteamID64, player.GetByUniqueID = find_player("SteamID"), find_player("SteamID64"), find_player("UniqueID")
function player.GetByID(index)
	local ply = Entity(index)
	return ply:IsPlayer() and ply or NULL
end
function Player(user_id)
	for _, ply in ipairs(player.GetAll()) do if ply:UserID() == user_id then return ply end end
	return NULL
end
if CLIENT then function LocalPlayer() return to_entity(host.local_player_index()) end end
function host.local_player() return to_entity(host.local_player_index()) end

ents = {}
function ents.GetAll() return to_list(host.list_entities()) end
function ents.Iterator() return ipairs(ents.GetAll()) end
function ents.GetCount() return #host.list_entities() end
function ents.GetByIndex(index) return Entity(index) end
function ents.GetMapCreatedEntity() return NULL end
local function find(matches)
	local found = {}
	for _, ent in ipairs(ents.GetAll()) do if ent:IsValid() and matches(ent) then found[#found + 1] = ent end end
	return found
end
function ents.FindByClass(class) return to_list(host.find_by_class(class)) end
function ents.FindByModel(model) return to_list(host.find_by_model(model)) end
function ents.FindByName(name) return to_list(host.find_by_name(name)) end
function ents.FindInSphere(center, radius) return to_list(host.find_in_sphere(center.x, center.y, center.z, radius)) end
function ents.FindInBox(a, b) return to_list(host.find_in_box(a.x, a.y, a.z, b.x, b.y, b.z)) end
function ents.FindInCone(origin, normal, range, cosine)
	return find(function(ent)
		local way = ent:WorldSpaceCenter() - origin
		return way:LengthSqr() <= range * range and way:GetNormalized():Dot(normal) >= cosine
	end)
end
function ents.FindAlongRay(from, to, mins, maxs)
	local hit = {}
	for _, index in ipairs(host.entities_on_line(from, to, mins or vector_origin, maxs or vector_origin)) do hit[index] = true end
	return find(function(ent) return hit[ent:EntIndex()] end)
end
function ents.FindInPVS() return find(function() return true end) end

team = {}
function team.GetAllTeams()
	local teams = {}
	for _, item in ipairs(host.list_teams()) do teams[item[1]] = { Name = item[2], Color = Color(255, 255, 100), Score = 0, Joinable = false } end
	return teams
end
function team.Valid(index) return team.GetAllTeams()[index] ~= nil end
function team.GetName(index) local item = team.GetAllTeams()[index] return item and item.Name or "" end
function team.GetColor(index) local item = team.GetAllTeams()[index] return item and item.Color or Color(255, 255, 100) end
function team.GetScore() return 0 end
function team.Joinable() return false end
function team.BestAutoJoinTeam() return TEAM_UNASSIGNED end
function team.GetPlayers(index)
	local players = {}
	for _, ply in ipairs(player.GetAll()) do if ply:Team() == index then players[#players + 1] = ply end end
	return players
end
function team.NumPlayers(index) return #team.GetPlayers(index) end
local function total(method)
	return function(index)
		local sum = 0
		for _, ply in ipairs(team.GetPlayers(index)) do sum = sum + ply[method](ply) end
		return sum
	end
end
team.TotalDeaths, team.TotalFrags = total("Deaths"), total("Frags")
TEAM_CONNECTING, TEAM_UNASSIGNED, TEAM_SPECTATOR = 0, 1001, 1002

--- Traces

local TRACE_VECTORS = { "StartPos", "RealStartPos", "HitPos", "Normal", "HitNormal" }
local function make_trace(data, mins, maxs)
	local filter, hit_when = data.filter, nil
	local filtered = {}
	if isfunction(filter) then hit_when = function(index) return filter(Entity(index)) == true end
	elseif isentity(filter) then filtered[1] = filter:EntIndex()
	elseif istable(filter) then
		for _, item in ipairs(filter) do
			if isentity(item) then filtered[#filtered + 1] = item:EntIndex() end
			if isstring(item) then for _, ent in ipairs(ents.FindByClass(item)) do filtered[#filtered + 1] = ent:EntIndex() end end
		end
	end
	local result = host.trace(data.start, data.endpos, filtered, data.whitelist or false, hit_when, mins, maxs)
	if not result then error("A trace needs places made of numbers", 3) end
	for _, name in ipairs(TRACE_VECTORS) do result[name] = Vector(result[name][1], result[name][2], result[name][3]) end
	result.Entity = result.Hit and Entity(result.Entity) or NULL
	if data.output then
		for key, value in pairs(result) do data.output[key] = value end
		return data.output
	end
	return result
end
function util.TraceLine(data) return make_trace(data) end
function util.TraceHull(data) return make_trace(data, data.mins, data.maxs) end
function util.TraceEntity(data, ent) return make_trace(data, ent:OBBMins(), ent:OBBMaxs()) end

--- constraint

constraint = {}
function constraint.GetTable(ent)
	local list = {}
	for i, item in ipairs(host.list_constraints(id(ent))) do
		local con, held = host.to_constraint(item), {}
		for _, held_ent in ipairs { con.Ent1, con.Ent2 } do held[#held + 1] = { Index = held_ent:EntIndex(), Entity = held_ent } end
		list[i] = { Type = con.Type, Ent1 = con.Ent1, Ent2 = con.Ent2, Constraint = con, Entity = held }
	end
	return list
end
function constraint.HasConstraints(ent) return #host.list_constraints(id(ent)) > 0 end
function constraint.FindConstraints(ent, kind)
	local found = {}
	for _, item in ipairs(constraint.GetTable(ent)) do if item.Type == kind then found[#found + 1] = item end end
	return found
end
function constraint.FindConstraint(ent, kind) return constraint.FindConstraints(ent, kind)[1] end
function constraint.RemoveAll(ent) return host.remove_constraints(id(ent)) end
function constraint.RemoveConstraints(ent, kind)
	local found = constraint.FindConstraints(ent, kind)
	for _, item in ipairs(found) do item.Constraint:Remove() end
	return #found > 0, #found
end

-- In the game it is an entity of its own, here it only has what scripts ask it for
local CLASSES = { NoCollide = "logic_collision_pair", Rope = "phys_lengthconstraint", Elastic = "phys_spring", Axis = "phys_hinge", Slider = "phys_slideconstraint",
	Keepupright = "phys_keepupright" }
local Constraint, known_constraints = {}, setmetatable({}, { __mode = "v" })
local watched, removed_by_script = {}, {} -- number -> a constraint whose end somebody waits for, and whether a script removes it just now
Constraint.__index = Constraint
function Constraint:IsValid() return host.has_constraint(constraint_ids[self]) end
function Constraint:Remove()
	local number = constraint_ids[self]
	removed_by_script[number] = true
	host.remove_constraint(number)
	removed_by_script[number] = nil
end
function Constraint:CallOnRemove(name, fn, ...)
	removal_calls[self] = removal_calls[self] or {}
	removal_calls[self][name] = { fn, { n = select("#", ...), ... } }
	watched[constraint_ids[self]] = self
end
Constraint.RemoveCallOnRemove = E.RemoveCallOnRemove
function Constraint:DeleteOnRemove(other)
	gone_with[self] = gone_with[self] or {}
	gone_with[self][other] = true
	watched[constraint_ids[self]] = self
end
function host.constraint_removed(number)
	local con = watched[number]
	if not con then return end
	watched[number] = nil
	-- In the game it goes at the end of the tick, and the script that removes it is not ready for the calls before
	if removed_by_script[number] then timer.Simple(0, function() finish_removal(con) end) else finish_removal(con) end
end
function Constraint:GetClass() return CLASSES[self.Type] or "phys_constraint" end
function Constraint:IsConstraint() return true end
function Constraint:__tostring() return self:IsValid() and "Entity [" .. self:GetClass() .. "]" or "[NULL Entity]" end
function Constraint:SetKeyValue() end -- nothing pulls at it
Constraint.Fire = Constraint.SetKeyValue
function host.to_constraint(item)
	local number = item[4]
	local con = known_constraints[number]
	if not con then
		con = setmetatable({ Type = item[1], Ent1 = to_entity(item[2]), Ent2 = item[3] and to_entity(item[3]) or nil }, Constraint)
		known_constraints[number], constraint_ids[con] = con, number
	end
	return con
end
function host.live_fields.Constraints(index)
	local list = {}
	for i, item in ipairs(host.list_constraints(index)) do list[i] = host.to_constraint(item) end
	return list[1] and list or nil
end
local function constrain(kind, first, second, length)
	local number = host.add_constraint(kind, id(first, 3), id(second, 3), length)
	return number ~= nil and host.to_constraint({ kind, id(first), id(second), number })
end
for name in ("Weld Axis Ballsocket AdvBallsocket NoCollide Elastic Slider"):gmatch("%S+") do
	constraint[name] = function(first, second) return constrain(name, first, second) end
end
function constraint.Rope(first, second, _, _, _, _, length, added) return constrain("Rope", first, second, length + (added or 0)) end
function constraint.Keepupright(ent)
	local number = host.add_constraint("Keepupright", id(ent))
	return number ~= nil and host.to_constraint({ "Keepupright", id(ent), false, number })
end
construct = { SetPhysProp = function(_, ent, _, phys, data)
	phys = phys or ent:GetPhysicsObject()
	if not phys:IsValid() then return end
	if data.Material then phys:SetMaterial(data.Material) end
	if data.GravityToggle ~= nil then phys:EnableGravity(data.GravityToggle) end
end }

--- Entities with code in Lua: the class is a table, each entity gets what is in it

scripted_ents = {}
local classes = {}
local scripted = {} -- entity -> when it thinks again
function scripted_ents.Register(class, name) classes[name] = class end
function scripted_ents.GetStored(name) return classes[name] and { t = classes[name], type = "anim", Base = classes[name].Base } end
function scripted_ents.GetMember(name, key)
	local class = scripted_ents.Get(name)
	return class and class[key]
end
function scripted_ents.GetList() return classes end

--- A class with all that it has from the class that it is based on, which is its field BaseClass
local function inherit(class, base)
	for key, value in pairs(base) do
		if class[key] == nil then class[key] = value
		elseif key ~= "BaseClass" and istable(class[key]) and istable(value) then inherit(class[key], value) end
	end
	class.BaseClass = base
	return class
end
function scripted_ents.Get(name)
	if not classes[name] then return nil end
	local class = table.Copy(classes[name])
	local base = class.Base ~= name and scripted_ents.Get(class.Base)
	return base and inherit(class, base) or class
end
baseclass = { Get = function(name) return scripted_ents.Get(name) or {} end, Set = function() end }

-- The classes of the game that all others are based on
local base_entity = { Type = "anim" }
for name in ("Initialize KeyValue OnRestore OnRemove StartTouch EndTouch Touch Use SetupDataTables"):gmatch("%S+") do base_entity[name] = function() end end
scripted_ents.Register(base_entity, "base_entity")
scripted_ents.Register({ Type = "anim", Base = "base_entity" }, "base_anim")
local gmodentity = { Type = "anim", Base = "base_anim", Spawnable = false }
function gmodentity:SetOverlayText(text) self:SetNWString("GModOverlayText", text) end
function gmodentity:GetOverlayText() return self:GetNWString("GModOverlayText", "") end
function gmodentity:SetPlayer(ply) self.Founder = ply end
function gmodentity:GetPlayer() return self.Founder or self:CPPIGetOwner() or NULL end
function gmodentity:GetPlayerName()
	local ply = self:GetPlayer()
	return ply:IsValid() and ply:Nick() or ""
end
-- The view of the player has no hints, cards have theirs
function gmodentity:BeingLookedAtByLocalPlayer() return false end
scripted_ents.Register(gmodentity, "base_gmodentity")

--- Runs the files of a class, as the game does when it starts
function host.load_class(name)
	local old = ENT
	ENT = { ClassName = name, Folder = "entities/" .. name }
	include("entities/" .. name .. "/" .. (SERVER and "init" or "cl_init") .. ".lua")
	scripted_ents.Register(ENT, name)
	ENT = old
end

--- An entity of the world gets the code of its class. One side may have none for it
local function give_class(ent, name)
	local fields, class = fields_of[ent], scripted_ents.Get(name)
	if not class then return false end
	for key, value in pairs(class) do fields[key] = value end
	fields.ENT, fields.Entity = classes[name], ent
	if fields.SetupDataTables then ent:SetupDataTables() end
	return true
end
local function initialize(ent)
	scripted[ent] = 0
	if fields_of[ent].Initialize then ent:Initialize() end
end
function host.start_entity(index, name)
	local ent = Entity(index)
	if give_class(ent, name) then initialize(ent) end
	return ent
end

--- Entities that scripts make: props, seats, and those with code in Lua that are no components of the circuit. The client hears of those with code,
--- and runs its own part of it if it has one
local SPAWN = "outwire_spawned"
util.AddNetworkString(SPAWN)
if CLIENT then
	net.Receive(SPAWN, function()
		local index, name = net.ReadUInt(16), net.ReadString()
		if classes[name] and index_of[Entity(index)] then host.start_entity(index, name) end
	end)
end
local ENGINE_CLASSES = { prop_physics = true, prop_vehicle_prisoner_pod = true }
local unspawned = setmetatable({}, { __mode = "k" })
function ents.Create(name)
	local index = (classes[name] or ENGINE_CLASSES[name]) and host.create_entity(name)
	if not index then error("Entities of the class '" .. tostring(name) .. "' cannot be made here", 2) end
	local ent = Entity(index)
	if give_class(ent, name) then unspawned[ent] = true end
	return ent
end
function E:Spawn()
	id(self)
	if not unspawned[self] then return end
	unspawned[self] = nil
	if SERVER then
		host.send_apart(function()
			net.Start(SPAWN)
			net.WriteUInt(id(self), 16)
			net.WriteString(self:GetClass())
			net.Broadcast()
		end)
	end
	initialize(self)
end
if CLIENT then
	--- An entity that only this side knows
	function ents.CreateClientside(name)
		if not classes[name] then return NULL end
		local ent = Entity(host.create_local(name))
		give_class(ent, name)
		unspawned[ent] = true
		return ent
	end
end
function DoPropSpawnedEffect() end
function FixInvalidPhysicsObject() end
function MakeProp(ply, pos, angles, model)
	local prop = ents.Create("prop_physics")
	prop:SetModel(model)
	prop:SetPos(pos)
	prop:SetAngles(angles)
	prop:SetCreator(ply)
	prop:Spawn()
	return prop
end
function host.think()
	local now, due = CurTime(), {}
	for ent, next_think in pairs(scripted) do
		if now >= next_think and fields_of[ent] and fields_of[ent].Think then due[#due + 1] = ent end
	end
	for _, ent in ipairs(due) do
		if scripted[ent] then -- an earlier one could remove it
			scripted[ent] = SERVER and now + 0.2 or 0 -- a client does it in every frame
			ProtectedCall(fields_of[ent].Think, ent)
		end
	end
end
function E:NextThink(time)
	id(self)
	if SERVER and scripted[self] then scripted[self] = time end
end
function host.next_think(ent) return scripted[ent] end
function E:SetNextClientThink(time)
	id(self)
	if CLIENT and scripted[self] then scripted[self] = time end
end

--- duplicator: an entity out of a dupe gets in its field EntityMods what it has written there with StoreEntityModifier(), and then does its own part of
--- the paste. What the circuit knows by itself (place, ports, wires) is not in there

duplicator = { EntityModifiers = { trail = function() end } }
function duplicator.RegisterEntityModifier(name, apply) duplicator.EntityModifiers[name] = apply end
function duplicator.StoreEntityModifier(ent, name, data)
	local fields = fields_of[ent]
	if not fields then return end
	fields.EntityMods = fields.EntityMods or {}
	fields.EntityMods[name] = data
end
function duplicator.ClearEntityModifier(ent, name)
	local fields = fields_of[ent]
	if fields and fields.EntityMods then fields.EntityMods[name] = nil end
end
function duplicator.SetLocalPos() end
function duplicator.SetLocalAng() end
function duplicator.Paste() return {}, {} end
function duplicator.IsAllowed() return true end
function duplicator.CreateConstraintFromTable() end

--- ENT:PostEntityPaste() with the data of a dupe, in which numbers of entities are those that they have now
function host.paste_entity(index, mods, others)
	local ent, created = Entity(index), {}
	for _, other in ipairs(others) do created[other] = Entity(other) end
	local fields = fields_of[ent]
	fields.EntityMods = mods
	if fields.PostEntityPaste then ent:PostEntityPaste(ent:CPPIGetOwner(), ent, created) end
end
--- All entities of a dupe are there, Advanced Duplicator 2 tells it to everybody
function host.finish_paste(indices)
	local created = {}
	for _, index in ipairs(indices) do created[index] = Entity(index) end
	hook.Run("AdvDupe_FinishPasting", { { CreatedEntities = created } }, 1)
end

--- Entities that come and go

function host.entity_created(index) hook.Run("OnEntityCreated", Entity(index)) end
function host.entity_removed(index)
	local ent = Entity(index)
	local on_remove = scripted[ent] and fields_of[ent].OnRemove
	scripted[ent] = nil
	if on_remove then ProtectedCall(on_remove, ent, false) end
	finish_removal(ent)
	ProtectedCall(hook.Run, "EntityRemoved", ent, false)
	index_of[ent], fields_of[ent], by_index[index], shared_of[ent], physics[ent] = nil, nil, nil, nil, nil
end

-- Who may change what: the same rule as for chips of E2. Scripts ask for it as for any prop protection (CPPI)
CPPI = {}
function E:CPPIGetOwner() return to_entity(host.get_owner(id(self))) end
E.CPPISetOwner = E.SetCreator
function E:CPPICanTool(ply) return host.can_change(id(ply), id(self)) end
E.CPPICanPhysgun, E.CPPICanPickup = E.CPPICanTool, E.CPPICanTool
-- The keypad of the game keeps the keys that a player holds, after all hooks have heard of them
if SERVER then
	local function set_key(ply, key, is_down)
		ply.keystate = ply.keystate or {}
		ply.keystate[key] = is_down
	end
	function GAMEMODE:PlayerButtonDown(ply, key) set_key(ply, key, true) end
	function GAMEMODE:PlayerButtonUp(ply, key) set_key(ply, key, nil) end
end
--- Prop protections take these to know whose it is
function GAMEMODE:PlayerSpawnedProp(ply, _, ent) ent:CPPISetOwner(ply) end
GAMEMODE.PlayerSpawnedRagdoll = GAMEMODE.PlayerSpawnedProp
function GAMEMODE:PlayerSpawnedVehicle(ply, ent) ent:CPPISetOwner(ply) end
GAMEMODE.PlayerSpawnedSENT = GAMEMODE.PlayerSpawnedVehicle
function GAMEMODE:CanTool(ply, trace) return host.can_change(id(ply), index_of[trace.Entity] or -1) end
function GAMEMODE:PhysgunPickup(ply, ent) return host.can_change(id(ply), index_of[ent] or -1) end
`,ra=String.raw`
local host = ...
local floor = math.floor

file = {}
function file.Find(pattern, place, sorting) return host.find_files(pattern, place, sorting) end
function file.Read(path, place) return host.read_file(path, place == true and "GAME" or place or "DATA") end
function file.Exists(path, place) return host.file_exists(path, place or "DATA") end
function file.IsDir(path, place) return host.is_folder(path, place or "DATA") end
function file.Time(path, place) return host.file_time(path, place or "DATA") end
function file.Size(path, place)
	local text = file.Read(path, place)
	return text and #text or -1
end
function file.CreateDir(path) host.create_folder(path) end
function file.Delete(path) return host.delete_file(path) end

--- The game only writes files with these endings
local WRITABLE = {}
for ending in ("txt dat json xml csv dem vcd gma mdl phy vvd vtx ani vtf vmt png jpg jpeg mp3 wav ogg"):gmatch("%S+") do WRITABLE[ending] = true end
local function can_write(path) return WRITABLE[(path:lower():match("%.(%w+)$"))] or false end
function file.Write(path, text)
	if not can_write(path) then return false end
	host.write_file(path, text, false)
	return true
end
function file.Append(path, text)
	if not can_write(path) then return false end
	host.write_file(path, text, true)
	return true
end
function file.Rename(from, to)
	local text = file.Read(from)
	if not text or file.Exists(to) or not file.Write(to, text) then return false end
	return file.Delete(from)
end
--- Nothing takes long here, but scripts count on an answer that comes later
function file.AsyncRead(path, place, done)
	local text = file.Read(path, place)
	timer.Simple(0, function() done(path, place, text and FSASYNC_OK or FSASYNC_ERR_FILEOPEN, text) end)
	return FSASYNC_OK
end

--- { path, text, at, can_read, can_write, parts }: what is written at the end waits in parts, so that many small ones are fast

local File = host.new_kind("File", TYPE_FILE)
function file.Open(path, mode, place)
	local kind, is_both = mode:sub(1, 1), mode:find("+", 1, true) ~= nil
	local writes = kind ~= "r" or is_both
	if writes and ((place or "DATA") ~= "DATA" or not can_write(path)) then return nil end
	local text = kind ~= "w" and file.Read(path, place) or nil
	if not text then
		if kind == "r" then return nil end
		text = ""
		file.Write(path, text)
	end
	return setmetatable({
		path = path, text = text, parts = {}, size = #text, at = kind == "a" and #text or 0, can_read = kind == "r" or is_both, can_write = writes, appends = kind == "a"
	}, File)
end
local function join(self)
	if #self.parts > 0 then
		self.text = self.text .. table.concat(self.parts)
		self.parts = {}
	end
	return self.text
end
function File:Size() return self.size end
function File:Tell() return self.at end
function File:Seek(at) self.at = math.Clamp(at, 0, self.size) end
function File:Skip(count) self:Seek(self.at + count) return self.at end
function File:EndOfFile() return self.at >= self.size end
function File:Read(count)
	if not self.can_read then return nil end
	local text = join(self):sub(self.at + 1, count and self.at + count or -1)
	self:Skip(#text)
	return text ~= "" and text or nil
end
function File:ReadLine()
	if self:EndOfFile() then return nil end
	return self:Read((join(self):find("\n", self.at + 1, true) or self.size) - self.at)
end
function File:Write(text)
	if not self.can_write then return end
	text = tostring(text)
	if self.appends then self.at = self.size end
	if self.at == self.size then self.parts[#self.parts + 1] = text
	else
		local old = join(self)
		self.text = old:sub(1, self.at) .. text .. old:sub(self.at + #text + 1)
	end
	self.at = self.at + #text
	self.size = math.max(self.size, self.at)
	self.is_changed = true
end
function File:Flush()
	if self.is_changed then file.Write(self.path, join(self)) end
	self.is_changed = false
end
function File:Close() self:Flush() end
function File:__tostring() return "File [" .. self.path .. "]" end

--- Numbers, the lowest byte first

local function read_bytes(self, count)
	local text = self:Read(count)
	return text and #text == count and text or nil
end
local function to_number(text)
	local value = 0
	for i = #text, 1, -1 do value = value * 256 + text:byte(i) end
	return value
end
local function to_bytes(value, count)
	local bytes = {}
	for i = 1, count do
		bytes[i] = string.char(value % 256)
		value = floor(value / 256)
	end
	return table.concat(bytes)
end
local function integer(name, count, is_signed)
	File["Read" .. name] = function(self)
		local text = read_bytes(self, count)
		local value = text and to_number(text)
		return value and is_signed and value >= 2 ^ (count * 8 - 1) and value - 2 ^ (count * 8) or value
	end
	File["Write" .. name] = function(self, value) self:Write(to_bytes(floor(tonumber(value) or 0), count)) end
end
integer("Byte", 1) integer("Short", 2, true) integer("UShort", 2) integer("Long", 4, true) integer("ULong", 4)
function File:ReadBool() local value = self:ReadByte() return value and value ~= 0 or false end
function File:WriteBool(value) self:WriteByte(value and 1 or 0) end
for name, count in pairs { Float = 4, Double = 8 } do
	File["Read" .. name] = function(self)
		local text = read_bytes(self, count)
		return text and host.bytes_to_number(text)
	end
	File["Write" .. name] = function(self, value) self:Write(host.number_to_bytes(tonumber(value) or 0, count)) end
end
function File:ReadUInt64() local text = read_bytes(self, 8) return text and host.bytes_to_uint64(text) end
function File:WriteUInt64(value) self:Write(host.uint64_to_bytes(tostring(value))) end
`,ia=String.raw`
local host = ...
local floor, ceil, abs, min, max, random = math.floor, math.ceil, math.abs, math.min, math.max, math.random
local pairs, ipairs, next, select, tostring, tonumber = pairs, ipairs, next, select, tostring, tonumber

--- string

function string.PatternSafe(s) return (s:gsub("([%(%)%.%%%+%-%*%?%[%]%^%$])", "%%%1"):gsub("%z", "%%z")) end

function string.ToTable(s)
	local letters = {}
	for i = 1, #s do letters[i] = s:sub(i, i) end
	return letters
end
function string.Explode(separator, s, is_pattern)
	if separator == "" then return string.ToTable(s) end
	local parts, at = {}, 1
	while true do
		local from, to = s:find(separator, at, not is_pattern)
		if not from or to < from then break end
		parts[#parts + 1] = s:sub(at, from - 1)
		at = to + 1
	end
	parts[#parts + 1] = s:sub(at)
	return parts
end
function string.Split(s, separator) return string.Explode(separator, s) end
function string.Implode(separator, parts) return table.concat(parts, separator) end
function string.Replace(s, find, replace)
	if find == "" then return s end
	return (s:gsub(find:PatternSafe(), (replace:gsub("%%", "%%%%"))))
end
function string.Left(s, count) return s:sub(1, count) end
function string.Right(s, count) return s:sub(-count) end
function string.GetChar(s, at) return s:sub(at, at) end
function string.SetChar(s, at, letter) return s:sub(1, at - 1) .. letter .. s:sub(at + 1) end
function string.StartsWith(s, start) return s:sub(1, #start) == start end
string.StartWith = string.StartsWith
function string.EndsWith(s, ending) return ending == "" or s:sub(-#ending) == ending end
function string.Trim(s, letter)
	letter = letter and letter:PatternSafe() or "%s"
	return s:match("^" .. letter .. "*(.-)" .. letter .. "*$") or s
end
function string.TrimLeft(s, letter) return s:match("^" .. (letter and letter:PatternSafe() or "%s") .. "*(.+)$") or "" end
function string.TrimRight(s, letter) return s:match("^(.-)" .. (letter and letter:PatternSafe() or "%s") .. "*$") or s end
function string.GetExtensionFromFilename(path) return path:match("%.([^%./\\]+)$") end
function string.StripExtension(path) return path:match("^(.+)%.[^%./\\]*$") or path end
function string.GetPathFromFilename(path) return path:match("^(.*[/\\])[^/\\]*$") or "" end
function string.GetFileFromFilename(path) return path:match("([^/\\]*)$") end
function string.Comma(number, separator)
	local sign, digits, rest = tostring(number):match("^(-?)(%d+)(.*)$")
	if not digits then return tostring(number) end
	separator = separator or ","
	return sign .. digits:reverse():gsub("(%d%d%d)", "%1" .. separator:reverse():gsub("%%", "%%%%")):reverse():gsub("^" .. separator:PatternSafe(), "") .. rest
end
function string.NiceSize(bytes)
	bytes = tonumber(bytes)
	if bytes <= 0 then return "0" end
	if bytes < 1000 then return bytes .. " Bytes" end
	if bytes < 1e6 then return math.Round(bytes / 1e3, 2) .. " KB" end
	if bytes < 1e9 then return math.Round(bytes / 1e6, 2) .. " MB" end
	return math.Round(bytes / 1e9, 2) .. " GB"
end
local TIMES = { { 60, 1, "second" }, { 3600, 60, "minute" }, { 86400, 3600, "hour" }, { 604800, 86400, "day" }, { 31536000, 604800, "week" } }
function string.NiceTime(seconds)
	if seconds == nil then return "a few seconds" end
	local _, size, unit = 0, 31536000, "year"
	for _, time in ipairs(TIMES) do
		if seconds < time[1] then size, unit = time[2], time[3] break end
	end
	local count = floor(seconds / size)
	return count .. " " .. unit .. (count == 1 and "" or "s")
end
function string.FormattedTime(seconds, text)
	seconds = seconds or 0
	local time = { h = floor(seconds / 3600), m = floor(seconds / 60) % 60, s = floor(seconds % 60), ms = (seconds - floor(seconds)) * 100 }
	if text then return text:format(time.h * 60 + time.m, time.s, time.ms) end
	return time
end
function string.ToMinutesSeconds(seconds) return string.FormattedTime(seconds, "%02i:%02i") end
function string.ToMinutesSecondsMilliseconds(seconds) return string.FormattedTime(seconds, "%02i:%02i:%02i") end
local JS_LETTERS = {
	["\\"] = "\\\\", ["\0"] = "\\x00", ["\b"] = "\\b", ["\t"] = "\\t", ["\n"] = "\\n", ["\v"] = "\\v", ["\f"] = "\\f", ["\r"] = "\\r",
	['"'] = '\\"', ["'"] = "\\'", ["\96"] = "\\\96", ["$"] = "\\$", ["{"] = "\\{", ["}"] = "\\}"
}
function string.JavascriptSafe(s)
	s = s:gsub(".", JS_LETTERS)
	return (s:gsub("\226\128\168", "\\\226\128\168"):gsub("\226\128\169", "\\\226\128\169"))
end
function string.FromColor(color) return ("%i %i %i %i"):format(color.r, color.g, color.b, color.a) end
function string.ToColor(s)
	local r, g, b, a = s:match("(%d+) (%d+) (%d+) (%d+)")
	return Color(r, g, b, a)
end
Format = string.format

-- ("text").name and ("text")[1]
local string_meta = debug.getmetatable("")
string_meta.__index = function(s, key)
	local value = string[key]
	if value ~= nil then return value end
	local at = tonumber(key)
	if at then return s:sub(at, at) end
end

--- table

function table.IsEmpty(t) return next(t) == nil end
function table.Empty(t) for key in pairs(t) do t[key] = nil end end
function table.Count(t)
	local count = 0
	for _ in pairs(t) do count = count + 1 end
	return count
end
function table.GetKeys(t)
	local keys = {}
	for key in pairs(t) do keys[#keys + 1] = key end
	return keys
end
function table.HasValue(t, value)
	for _, v in pairs(t) do if v == value then return true end end
	return false
end
function table.KeyFromValue(t, value) for key, v in pairs(t) do if v == value then return key end end end
function table.KeysFromValue(t, value)
	local keys = {}
	for key, v in pairs(t) do if v == value then keys[#keys + 1] = key end end
	return keys
end
function table.Add(to, from)
	if not istable(from) then return to end
	if not istable(to) then to = {} end
	for _, value in pairs(from) do to[#to + 1] = value end
	return to
end
function table.ForceInsert(t, value)
	t = t or {}
	t[#t + 1] = value
	return t
end
function table.Merge(to, from, over)
	for key, value in pairs(from) do
		if not over and istable(value) and istable(to[key]) then table.Merge(to[key], value) else to[key] = value end
	end
	return to
end
function table.Inherit(t, base)
	for key, value in pairs(base) do
		if t[key] == nil then t[key] = value elseif key ~= "BaseClass" and istable(t[key]) and istable(value) then table.Inherit(t[key], value) end
	end
	t.BaseClass = base
	return t
end
function table.Copy(t, done)
	if t == nil then return nil end
	local copy = {}
	done = done or {}
	done[t] = copy
	for key, value in pairs(t) do
		if istable(value) then copy[key] = done[value] or table.Copy(value, done)
		elseif isvector(value) then copy[key] = Vector(value)
		elseif isangle(value) then copy[key] = Angle(value)
		else copy[key] = value end
	end
	return setmetatable(copy, debug.getmetatable(t))
end
function table.CopyFromTo(from, to)
	table.Empty(to)
	table.Merge(to, from)
end
function table.ClearKeys(t, save_keys)
	local list = {}
	for key, value in pairs(t) do
		if save_keys then value.__key = key end
		list[#list + 1] = value
	end
	return list
end
function table.IsSequential(t)
	local i = 1
	for _ in pairs(t) do
		if t[i] == nil then return false end
		i = i + 1
	end
	return true
end
function table.Random(t)
	local wanted, i = random(1, table.Count(t)), 1
	for key, value in pairs(t) do
		if i == wanted then return value, key end
		i = i + 1
	end
end
function table.Shuffle(t)
	for i = #t, 2, -1 do
		local other = random(i)
		t[i], t[other] = t[other], t[i]
	end
end
function table.Reverse(t)
	local reversed, count = {}, #t
	for i = 1, count do reversed[i] = t[count - i + 1] end
	return reversed
end
function table.RemoveByValue(t, value)
	for i, v in ipairs(t) do
		if v == value then
			table.remove(t, i)
			return i
		end
	end
	return false
end
function table.SortByKey(t, descending)
	local keys = table.GetKeys(t)
	table.sort(keys, function(a, b)
		if descending then return t[a] < t[b] end
		return t[a] > t[b]
	end)
	return keys
end
function table.SortByMember(t, member, ascending)
	table.sort(t, function(a, b)
		a, b = a[member], b[member]
		if a == nil or b == nil then return a ~= nil end
		if ascending then return a < b end
		return a > b
	end)
end
function table.SortDesc(t) return table.sort(t, function(a, b) return a > b end) end
function table.GetWinningKey(t)
	local winner, highest = nil, -math.huge
	for key, value in pairs(t) do if value > highest then winner, highest = key, value end end
	return winner
end
function table.LowerKeyNames(t)
	local lower = {}
	for key, value in pairs(t) do
		if istable(value) then value = table.LowerKeyNames(value) end
		lower[isstring(key) and key:lower() or key] = value
	end
	return lower
end
function table.CollapseKeyValue(t)
	local result = {}
	for _, item in pairs(t) do
		result[item.Key] = istable(item.Value) and table.CollapseKeyValue(item.Value) or item.Value
	end
	return result
end
function table.Flip(t)
	local flipped = {}
	for key, value in pairs(t) do flipped[value] = key end
	return flipped
end
function table.ForEach(t, fn) for key, value in pairs(t) do fn(key, value) end end

local function quote(value) return isstring(value) and ("%q"):format(value) or tostring(value) end
function table.ToString(t, name, nice)
	local line, tab = nice and "\n" or "", nice and "\t" or ""
	local function write(value, depth, parents)
		if not istable(value) or parents[value] then return quote(value) end
		parents[value] = true
		local parts, is_list = {}, table.IsSequential(value)
		for key, v in pairs(value) do
			local text = is_list and "" or "[" .. quote(key) .. "]" .. (nice and " = " or "=")
			parts[#parts + 1] = tab:rep(depth + 1) .. text .. write(v, depth + 1, parents)
		end
		parents[value] = nil
		return "{" .. line .. table.concat(parts, "," .. line) .. line .. tab:rep(depth) .. "}"
	end
	return (name and name .. (nice and " = " or "=") or "") .. write(t, 0, {})
end

--- Keys of the same kind by their size, others by their text
local function is_before(a, b)
	if type(a) == type(b) and (isnumber(a) or isstring(a)) then return a < b end
	return tostring(a) < tostring(b)
end
local function iterate(t, keys)
	local i = 0
	return function()
		i = i + 1
		if keys[i] ~= nil then return keys[i], t[keys[i]] end
	end
end
function SortedPairs(t, descending)
	local keys = table.GetKeys(t)
	table.sort(keys, function(a, b) if descending then a, b = b, a end return is_before(a, b) end)
	return iterate(t, keys)
end
function SortedPairsByValue(t, descending)
	local keys = table.GetKeys(t)
	table.sort(keys, function(a, b) if descending then a, b = b, a end return is_before(t[a], t[b]) end)
	return iterate(t, keys)
end
function SortedPairsByMemberValue(t, member, descending)
	local keys = table.GetKeys(t)
	table.sort(keys, function(a, b) if descending then a, b = b, a end return is_before(t[a][member], t[b][member]) end)
	return iterate(t, keys)
end
function RandomPairs(t)
	local keys = table.GetKeys(t)
	table.Shuffle(keys)
	return iterate(t, keys)
end

--- math

math.tau = 2 * math.pi
math.Min, math.Max = min, max
function math.Clamp(value, low, high) return min(max(value, low), high) end
function math.Round(value, digits)
	local by = 10 ^ (digits or 0)
	return floor(value * by + 0.5) / by
end
function math.Truncate(value, digits)
	local by = 10 ^ (digits or 0)
	return (value < 0 and ceil or floor)(value * by) / by
end
function math.Sign(value) return value > 0 and 1 or value < 0 and -1 or 0 end
function math.SnapTo(value, step) return floor(value / step + 0.5) * step end
function math.Rand(low, high) return low + (high - low) * random() end
function math.Remap(value, low, high, to_low, to_high) return to_low + (value - low) / (high - low) * (to_high - to_low) end
function math.TimeFraction(start, finish, now) return (now - start) / (finish - start) end
function math.DistanceSqr(x1, y1, x2, y2) return (x2 - x1) ^ 2 + (y2 - y1) ^ 2 end
function math.Distance(x1, y1, x2, y2) return math.DistanceSqr(x1, y1, x2, y2) ^ 0.5 end
math.Dist = math.Distance
function math.NormalizeAngle(angle) return (angle + 180) % 360 - 180 end
function math.AngleDifference(a, b)
	local difference = math.NormalizeAngle(a - b)
	return difference < 180 and difference or difference - 360
end
function math.Approach(value, target, step)
	step = abs(step)
	if value < target then return min(value + step, target) end
	if value > target then return max(value - step, target) end
	return target
end
function math.ApproachAngle(value, target, step) return math.Approach(value, value + math.AngleDifference(target, value), step) end
function math.BinToInt(bits) return tonumber(bits, 2) end
function math.IntToBin(value)
	local bits = ""
	value = floor(tonumber(value))
	repeat
		bits, value = value % 2 .. bits, floor(value / 2)
	until value <= 0
	return bits
end
function math.Factorial(value)
	if value < 0 then return nil end
	local result = 1
	for i = 2, value do result = result * i end
	return result
end
function math.cot(angle) return 1 / math.tan(angle) end
function math.EaseInOut(t, ease_in, ease_out)
	ease_in, ease_out = ease_in or 0, ease_out or 1
	local sum = ease_in + ease_out
	if t == 0 or t == 1 or sum == 0 then return t end
	if sum > 1 then ease_in, ease_out = ease_in / sum, ease_out / sum end
	local speed = 1 / (2 - ease_in - ease_out)
	if t < ease_in then return speed / ease_in * t * t end
	if t < 1 - ease_out then return speed * (2 * t - ease_in) end
	t = 1 - t
	return 1 - speed / ease_out * t * t
end

local function knot(i, step) return (i - 3) * step end
function math.calcBSplineN(i, k, t, step)
	if k == 1 then return knot(i, step) <= t and t < knot(i + 1, step) and 1 or 0 end
	local left, right = knot(i + k - 1, step) - knot(i, step), knot(i + k, step) - knot(i + 1, step)
	local sum = 0
	if left ~= 0 then sum = (t - knot(i, step)) * math.calcBSplineN(i, k - 1, t, step) / left end
	if right ~= 0 then sum = sum + (knot(i + k, step) - t) * math.calcBSplineN(i + 1, k - 1, t, step) / right end
	return sum
end
function math.BSplinePoint(t, points, t_max)
	local point, step = Vector(), t_max / (#points - 3)
	for i, other in pairs(points) do point:Add(other * math.calcBSplineN(i, 4, t + step, step)) end
	return point
end

--- math.ease: the usual curves of easings.net
local ease = {}
math.ease = ease
local pi = math.pi
local function bounce(t)
	if t < 1 / 2.75 then return 7.5625 * t * t end
	if t < 2 / 2.75 then t = t - 1.5 / 2.75 return 7.5625 * t * t + 0.75 end
	if t < 2.5 / 2.75 then t = t - 2.25 / 2.75 return 7.5625 * t * t + 0.9375 end
	t = t - 2.625 / 2.75
	return 7.5625 * t * t + 0.984375
end
local CURVES = {
	Sine = function(t) return 1 - math.cos(t * pi / 2) end,
	Quad = function(t) return t ^ 2 end,
	Cubic = function(t) return t ^ 3 end,
	Quart = function(t) return t ^ 4 end,
	Quint = function(t) return t ^ 5 end,
	Expo = function(t) return t == 0 and 0 or t == 1 and 1 or 2 ^ (10 * t - 10) end,
	Circ = function(t) return 1 - (1 - t * t) ^ 0.5 end,
	Back = function(t) return 2.70158 * t ^ 3 - 1.70158 * t ^ 2 end,
	Bounce = function(t) return 1 - bounce(1 - t) end,
	Elastic = function(t) return (t == 0 or t == 1) and t or -2 ^ (10 * t - 10) * math.sin((t * 10 - 10.75) * 2 * pi / 3) end
}
for name, curve in pairs(CURVES) do
	ease["In" .. name] = curve
	ease["Out" .. name] = function(t) return 1 - curve(1 - t) end
	ease["InOut" .. name] = function(t)
		if t < 0.5 then return curve(2 * t) / 2 end
		return 1 - curve(2 - 2 * t) / 2
	end
end
-- These two have other numbers in the middle than twice the half of them
function ease.InOutBack(t)
	local by = 1.70158 * 1.525
	if t < 0.5 then return (2 * t) ^ 2 * ((by + 1) * 2 * t - by) / 2 end
	return ((2 * t - 2) ^ 2 * ((by + 1) * (2 * t - 2) + by) + 2) / 2
end
function ease.InOutElastic(t)
	if t == 0 or t == 1 then return t end
	local wave = math.sin((20 * t - 11.125) * 2 * pi / 4.5)
	if t < 0.5 then return -(2 ^ (20 * t - 10) * wave) / 2 end
	return 2 ^ (10 - 20 * t) * wave / 2 + 1
end

--- utf8, as in Lua 5.3 and with force()

utf8 = { charpattern = "[%z\1-\127\194-\244][\128-\191]*" }

--- The letter that starts at this byte: its code and its size, nil if there is none
local function decode(s, at)
	local first = s:byte(at)
	if not first then return nil end
	if first < 0x80 then return first, 1 end
	local size = first >= 0xC2 and first < 0xE0 and 2 or first >= 0xE0 and first < 0xF0 and 3 or first >= 0xF0 and first < 0xF5 and 4
	if not size then return nil end
	local code = first % 2 ^ (7 - size)
	for i = at + 1, at + size - 1 do
		local byte = s:byte(i)
		if not byte or byte < 0x80 or byte > 0xBF then return nil end
		code = code * 64 + byte % 64
	end
	if size == 3 and (code < 0x800 or code >= 0xD800 and code < 0xE000) or size == 4 and (code < 0x10000 or code > 0x10FFFF) then return nil end
	return code, size
end
local function place(s, at) return at < 0 and max(#s + at + 1, 0) or at end

function utf8.char(...)
	local letters = {}
	for i = 1, select("#", ...) do
		local code = select(i, ...)
		if code < 0 or code > 0x10FFFF then error("bad argument #" .. i .. " to 'char' (out of range)", 2) end
		if code < 0x80 then letters[i] = string.char(code)
		elseif code < 0x800 then letters[i] = string.char(0xC0 + floor(code / 64), 0x80 + code % 64)
		elseif code < 0x10000 then letters[i] = string.char(0xE0 + floor(code / 4096), 0x80 + floor(code / 64) % 64, 0x80 + code % 64)
		else letters[i] = string.char(0xF0 + floor(code / 262144), 0x80 + floor(code / 4096) % 64, 0x80 + floor(code / 64) % 64, 0x80 + code % 64) end
	end
	return table.concat(letters)
end
function utf8.codepoint(s, from, to)
	from = place(s, from or 1)
	to = place(s, to or from)
	local codes = {}
	while from <= to do
		local code, size = decode(s, from)
		if not code then error("invalid UTF-8 code", 2) end
		codes[#codes + 1] = code
		from = from + size
	end
	return unpack(codes)
end
function utf8.codes(s)
	local at = 1
	return function()
		if at > #s then return end
		local code, size = decode(s, at)
		if not code then error("invalid UTF-8 code", 2) end
		at = at + size
		return at - size, code
	end
end
function utf8.len(s, from, to)
	from, to = place(s, from or 1), place(s, to or -1)
	local count = 0
	while from <= to do
		local code, size = decode(s, from)
		if not code then return false, from end
		count, from = count + 1, from + size
	end
	return count
end
function utf8.offset(s, n, from)
	local function is_inside(at) local byte = s:byte(at) return byte and byte >= 0x80 and byte <= 0xBF end
	local at = place(s, from or (n >= 0 and 1 or #s + 1))
	if n == 0 then
		while at > 1 and is_inside(at) do at = at - 1 end
		return at
	end
	if is_inside(at) then error("initial position is a continuation byte", 2) end
	while n < 0 and at > 1 do
		repeat at = at - 1 until at <= 1 or not is_inside(at)
		n = n + 1
	end
	if n > 0 then
		n = n - 1
		while n > 0 and at <= #s do
			repeat at = at + 1 until not is_inside(at)
			n = n - 1
		end
	end
	if n == 0 then return at end
end
function utf8.force(s)
	local letters, at = {}, 1
	while at <= #s do
		local code, size = decode(s, at)
		letters[#letters + 1] = code and s:sub(at, at + size - 1) or "\239\191\189"
		at = at + (size or 1)
	end
	return table.concat(letters)
end
function utf8.sub(s, from, to)
	local letters = {}
	for letter in utf8.force(s):gmatch(utf8.charpattern) do letters[#letters + 1] = letter end
	from, to = from or 1, to or -1
	if from < 0 then from = max(#letters + from + 1, 1) end
	if to < 0 then to = #letters + to + 1 end
	return table.concat(letters, "", max(from, 1), min(to, #letters))
end
function utf8.GetChar(s, at) return utf8.sub(s, at, at) end

--- Others

function tobool(value) return not (value == nil or value == false or value == 0 or value == "0" or value == "false") end
function IsValid(object)
	if not object then return false end
	local is_valid = object.IsValid
	return is_valid and is_valid(object) or false
end
function AccessorFunc(t, field, name)
	t["Get" .. name] = function(self) return self[field] end
	t["Set" .. name] = function(self, value) self[field] = value end
end
function PrintTable(t, indent, done)
	indent, done = indent or 0, done or {}
	done[t] = true
	for key, value in SortedPairs(t) do
		local start = ("\t"):rep(indent) .. tostring(key)
		if istable(value) and not done[value] then
			MsgN(start, ":")
			PrintTable(value, indent + 1, done)
		else
			MsgN(start, "\t=\t", tostring(value))
		end
	end
end
`,aa=String.raw`
local host = ...
local pairs, ipairs, next, select, tostring, tonumber, unpack = pairs, ipairs, next, select, tostring, tonumber, unpack

CLIENT, SERVER = host.is_client, host.is_server
CLIENT_DLL, GAME_DLL = CLIENT, SERVER
VERSION, VERSIONSTR, BRANCH = 241029, "2024.10.29", "unknown"
-- No part of "jit" that does something: this is not LuaJIT
jit = { arch = "x86", os = "Windows", version = "LuaJIT 2.0.4", version_num = 20004 }

CurTime, RealTime, SysTime, FrameTime = host.cur_time, host.sys_time, host.sys_time, host.frame_time
UnPredictedCurTime = CurTime
function IsFirstTimePredicted() return true end
function GetHostName() return host.server_info("hostname") end
function IsMounted() return false end

--- Texts for the console

function Msg(...)
	for i = 1, select("#", ...) do host.write(tostring((select(i, ...)))) end
end
function MsgN(...) Msg(...) host.write("\n") end
function MsgC(...)
	for i = 1, select("#", ...) do
		local part = select(i, ...)
		if not IsColor(part) then host.write(tostring(part)) end
	end
end
function print(...)
	local parts = {}
	for i = 1, select("#", ...) do parts[i] = tostring((select(i, ...))) end
	host.write(table.concat(parts, "\t") .. "\n")
end
local function join(...)
	local parts = {}
	for i = 1, select("#", ...) do parts[i] = tostring((select(i, ...))) end
	return table.concat(parts)
end
function ErrorNoHalt(...) host.report(join(...)) end
function ErrorNoHaltWithStack(...) host.report(join(...) .. debug.traceback("", 2)) end
function Error(...) error(join(...), 2) end
function ProtectedCall(fn, ...)
	local results = { xpcall(fn, function(err) host.report(tostring(err) .. debug.traceback("", 2)) end, ...) }
	return unpack(results, 1, table.maxn(results))
end

--- Code

function CompileString(code, name, handle_error)
	local fn, err = loadstring(code, "@" .. name)
	if fn then return fn end
	if handle_error == false then return err end
	error(err, 0)
end
function RunString(code, name) CompileString(code, name or "RunString")() end
function CompileFile(path)
	local code = host.read_code(path)
	return code and CompileString(code, path) or nil
end

local folders = {} -- of the files that run now
function include(path)
	local folder = folders[#folders] or ""
	local stub = host.stubs[folder .. path] or host.stubs[path]
	if stub then return stub() end
	local full = host.read_code(folder .. path) and folder .. path or path
	local fn = CompileFile(full) or error("Couldn't include file '" .. path .. "' - File not found", 2)
	folders[#folders + 1] = full:GetPathFromFilename()
	local results = { xpcall(fn, function(err) return isstring(err) and err .. debug.traceback("", 2) or err end) }
	folders[#folders] = nil
	if not results[1] then error(results[2], 0) end
	return unpack(results, 2, table.maxn(results))
end
function AddCSLuaFile() end
function require(name) error("Module '" .. tostring(name) .. "' not found", 2) end

-- Both belong to the editor of the game, which is not here
host.stubs = {
	["starfall/editor/editor.lua"] = function() SF.Editor = {} end,
	["starfall/editor/docs.lua"] = function() SF.Docs = {} end
}

--- hook

hook = {}
GAMEMODE = {}
local hooks, lists = {}, {} -- event -> name -> function; event -> names in the order in which they run, made when it is needed

function hook.GetTable() return hooks end
function hook.Add(event, name, fn)
	if not isstring(event) or name == nil or not isfunction(fn) then error("hook.Add() needs an event, a name and a function", 2) end
	hooks[event] = hooks[event] or {}
	hooks[event][name] = fn
	lists[event] = nil
end
function hook.Remove(event, name)
	if not hooks[event] or name == nil then return end
	hooks[event][name] = nil
	lists[event] = nil
end
function hook.Call(event, gamemode, ...)
	local named = hooks[event]
	if named and next(named) ~= nil then
		local list = lists[event]
		if not list then
			list = table.GetKeys(named)
			lists[event] = list
		end
		for i = 1, #list do
			local name = list[i]
			local fn = named[name] -- nil if an earlier one has removed it
			local a, b, c, d, e, f
			if fn == nil then -- nothing to do
			elseif isstring(name) then a, b, c, d, e, f = fn(...)
			elseif IsValid(name) then a, b, c, d, e, f = fn(name, ...)
			else hook.Remove(event, name) end
			if a ~= nil then return a, b, c, d, e, f end
		end
	end
	local fn = gamemode and gamemode[event]
	if fn then return fn(gamemode, ...) end
end
function hook.Run(event, ...) return hook.Call(event, GAMEMODE, ...) end
host.run_hook = hook.Run

gamemode = { Call = hook.Run }
-- Events of the engine: player_say and others come as hooks when the world has them
gameevent = { Listen = function() end }

--- Console

local ConVar = host.new_kind("ConVar", TYPE_CONVAR)
local convars = {}
local function get_convar(name)
	name = name:lower()
	if not host.has_convar(name) then return nil end
	local convar = convars[name]
	if not convar then
		convar = setmetatable({ name = name }, ConVar)
		convars[name] = convar
	end
	return convar
end
function ConVar:GetName() return self.name end
function ConVar:GetString() return (host.get_convar(self.name)) end
function ConVar:GetFloat() return tonumber(self:GetString()) or 0 end
function ConVar:GetInt() return math.Truncate(self:GetFloat()) end
function ConVar:GetBool() return self:GetFloat() ~= 0 end
function ConVar:GetDefault() return (select(2, host.get_convar(self.name))) end
function ConVar:GetHelpText() return (select(3, host.get_convar(self.name))) end
function ConVar:GetMin() return (select(4, host.get_convar(self.name))) end
function ConVar:GetMax() return (select(5, host.get_convar(self.name))) end
function ConVar:GetFlags() return 0 end
function ConVar:IsFlagSet() return false end
function ConVar:SetString(value) host.set_convar(self.name, tostring(value)) end
ConVar.SetFloat, ConVar.SetInt = ConVar.SetString, ConVar.SetString
function ConVar:SetBool(value) self:SetString(value and 1 or 0) end
function ConVar:Revert() self:SetString(self:GetDefault()) end
function ConVar:__tostring() return "ConVar [" .. self.name .. "]" end

function CreateConVar(name, default, _, help, low, high)
	host.create_convar(name:lower(), tostring(default), help or "", low, high)
	return get_convar(name)
end
function CreateClientConVar(name, default, _, _, help, low, high) return CreateConVar(name, default, 0, help, low, high) end
GetConVar, GetConVar_Internal = get_convar, get_convar
function GetConVarNumber(name) local convar = get_convar(name) return convar and convar:GetFloat() or 0 end
function GetConVarString(name) local convar = get_convar(name) return convar and convar:GetString() or "" end

cvars = {}
local callbacks = {} -- name -> { { id, function } }
function cvars.String(name, default) local convar = get_convar(name) return convar and convar:GetString() or default end
function cvars.Number(name, default) local convar = get_convar(name) return convar and convar:GetFloat() or default end
function cvars.Bool(name, default)
	local convar = get_convar(name)
	if convar then return convar:GetBool() end
	return default
end
function cvars.RemoveChangeCallback(name, id)
	local list = callbacks[name:lower()] or {}
	for i = #list, 1, -1 do
		if list[i][1] == id then table.remove(list, i) end
	end
end
function cvars.AddChangeCallback(name, fn, id)
	if id ~= nil then cvars.RemoveChangeCallback(name, id) end
	name = name:lower()
	callbacks[name] = callbacks[name] or {}
	table.insert(callbacks[name], { id, fn })
end
function cvars.GetConVarCallbacks(name) return callbacks[name:lower()] end
function host.convar_changed(name, old, new)
	for _, callback in ipairs(table.Copy(callbacks[name] or {})) do callback[2](name, old, new) end
end

concommand = {}
local commands = {}
function concommand.Add(name, fn)
	commands[name:lower()] = fn
	host.add_command(name:lower())
end
function concommand.Remove(name)
	commands[name:lower()] = nil
	host.remove_command(name:lower())
end
function concommand.GetTable() return commands end
function concommand.Run(ply, name, args, text)
	local fn = commands[name:lower()]
	if fn then fn(ply, name, args, text or table.concat(args, " ")) end
	return fn ~= nil
end
function host.run_command(name, args) concommand.Run(host.local_player(), name, args) end
function RunConsoleCommand(name, ...) host.run_console(name, { ... }) end
-- What a chip may do with the console of the player is not decided yet, so nothing
function IsConCommandBlocked() return true end

--- Timers, see system_api.js

timer = {
	Create = function(name, delay, count, fn)
		if not isfunction(fn) then error("timer.Create() needs a function", 2) end
		host.create_timer(tostring(name), delay, count, fn)
	end,
	Simple = function(delay, fn)
		if not isfunction(fn) then error("timer.Simple() needs a function", 2) end
		host.create_timer(nil, delay, 1, fn)
	end,
	Exists = host.has_timer, Remove = host.remove_timer, Adjust = host.adjust_timer,
	Start = host.start_timer, Stop = host.stop_timer, Pause = host.pause_timer, UnPause = host.unpause_timer, Toggle = host.toggle_timer,
	TimeLeft = host.timer_left, RepsLeft = host.timer_reps, Check = function() end
}
timer.Destroy = timer.Remove

--- Messages between both sides. Vectors and angles keep all of their digits here, in the game they lose some

net = { Receivers = {} }
util = {}

local network_names, network_ids = {}, {}
function util.AddNetworkString(name)
	if not network_ids[name] then
		network_names[#network_names + 1] = name
		network_ids[name] = #network_names
	end
	return network_ids[name]
end
function util.NetworkStringToID(name) return network_ids[name] or 0 end
function util.NetworkIDToString(id) return network_names[id] end

function net.Receive(name, fn) net.Receivers[name:lower()] = fn end
function host.receive(name, bits, ply)
	local fn = net.Receivers[name:lower()]
	if fn then fn(bits, ply) end
	return fn ~= nil
end

--- Runs something that sends messages of its own, also while another one is being written
function host.send_apart(send)
	host.net_hold()
	ProtectedCall(send)
	host.net_release()
end
function net.Start(name) host.net_start(name) return true end
net.Abort, net.BytesWritten, net.BytesLeft = host.net_abort, host.net_written, host.net_left
local function get_indices(players)
	if not istable(players) then players = { players } end
	if getmetatable(players) == FindMetaTable("CRecipientFilter") then players = players:GetPlayers() end
	local indices = {}
	for _, ply in pairs(players) do
		if IsValid(ply) and ply:IsPlayer() then indices[#indices + 1] = ply:EntIndex() end
	end
	return indices
end
function net.Send(players) host.net_send(get_indices(players)) end
function net.Broadcast() host.net_send(get_indices(player.GetHumans())) end
function net.SendOmit(omitted)
	local is_omitted, indices = {}, {}
	for _, index in ipairs(get_indices(omitted)) do is_omitted[index] = true end
	for _, index in ipairs(get_indices(player.GetHumans())) do
		if not is_omitted[index] then indices[#indices + 1] = index end
	end
	host.net_send(indices)
end
-- Everybody sees everything in our world
net.SendPVS, net.SendPAS = net.Broadcast, net.Broadcast
function net.SendToServer() host.net_send(nil) end

net.WriteUInt, net.ReadUInt = host.write_uint, host.read_uint
net.WriteInt, net.ReadInt = host.write_int, host.read_int
net.WriteFloat, net.ReadFloat = host.write_float, host.read_float
net.WriteDouble, net.ReadDouble = host.write_double, host.read_double
net.WriteString, net.ReadString = host.write_string, host.read_string
net.WriteData, net.ReadData = host.write_data, host.read_data
function net.WriteBit(value) host.write_uint((value == true or value == 1) and 1 or 0, 1) end
function net.ReadBit() return host.read_uint(1) end
function net.WriteBool(value) host.write_uint(value and 1 or 0, 1) end
function net.ReadBool() return host.read_uint(1) == 1 end
function net.WriteUInt64(value)
	value = value:len() < 20 and value or "0"
	host.write_uint64(value)
end
net.ReadUInt64 = host.read_uint64
function net.WriteEntity(ent) host.write_uint(IsValid(ent) and ent:EntIndex() or 0, MAX_EDICT_BITS) end
function net.ReadEntity()
	local index = host.read_uint(MAX_EDICT_BITS)
	return index == 0 and NULL or Entity(index)
end
net.WritePlayer, net.ReadPlayer = net.WriteEntity, net.ReadEntity
local function write_floats(value) for i = 1, 3 do host.write_float(value[i]) end end
net.WriteVector, net.WriteAngle, net.WriteNormal = write_floats, write_floats, write_floats
function net.ReadVector() return Vector(host.read_float(), host.read_float(), host.read_float()) end
function net.ReadAngle() return Angle(host.read_float(), host.read_float(), host.read_float()) end
net.ReadNormal = net.ReadVector
function net.WriteMatrix(matrix) for i = 1, 16 do host.write_float(matrix[i]) end end
function net.ReadMatrix()
	local matrix = Matrix()
	for i = 1, 16 do matrix[i] = host.read_float() end
	return matrix
end
function net.WriteColor(color, has_alpha)
	local r, g, b, a = color:Unpack()
	net.WriteUInt(r, 8) net.WriteUInt(g, 8) net.WriteUInt(b, 8)
	if has_alpha ~= false then net.WriteUInt(a, 8) end
end
function net.ReadColor(has_alpha)
	return Color(net.ReadUInt(8), net.ReadUInt(8), net.ReadUInt(8), has_alpha ~= false and net.ReadUInt(8) or 255)
end
function net.WriteTable(t)
	for key, value in pairs(t) do
		net.WriteType(key)
		net.WriteType(value)
	end
	net.WriteType(nil)
end
function net.ReadTable()
	local t = {}
	while true do
		local key = net.ReadType()
		if key == nil then return t end
		t[key] = net.ReadType()
	end
end
net.WriteVars = {
	[TYPE_NIL] = function() end, [TYPE_STRING] = net.WriteString, [TYPE_NUMBER] = net.WriteDouble, [TYPE_TABLE] = net.WriteTable,
	[TYPE_BOOL] = net.WriteBool, [TYPE_ENTITY] = net.WriteEntity, [TYPE_VECTOR] = net.WriteVector, [TYPE_ANGLE] = net.WriteAngle,
	[TYPE_MATRIX] = net.WriteMatrix, [TYPE_COLOR] = net.WriteColor
}
net.ReadVars = {
	[TYPE_NIL] = function() end, [TYPE_STRING] = net.ReadString, [TYPE_NUMBER] = net.ReadDouble, [TYPE_TABLE] = net.ReadTable,
	[TYPE_BOOL] = net.ReadBool, [TYPE_ENTITY] = net.ReadEntity, [TYPE_VECTOR] = net.ReadVector, [TYPE_ANGLE] = net.ReadAngle,
	[TYPE_MATRIX] = net.ReadMatrix, [TYPE_COLOR] = net.ReadColor
}
function net.WriteType(value)
	local id = IsColor(value) and TYPE_COLOR or TypeID(value)
	local write = net.WriteVars[id] or error("net.WriteType: Couldn't write " .. type(value) .. " (type " .. id .. ")", 2)
	net.WriteUInt(id, 8)
	write(value)
end
function net.ReadType(id)
	id = id or net.ReadUInt(8)
	local read = net.ReadVars[id] or error("net.ReadType: Couldn't read type " .. tostring(id), 2)
	return read()
end

--- util

util.CRC, util.MD5, util.SHA1, util.SHA256 = host.crc32, host.md5, host.sha1, host.sha256
util.Compress, util.Decompress = host.compress, host.decompress
function util.Base64Encode(data, is_inline)
	local text = host.encode_base64(data)
	return is_inline and text or (text:gsub(("."):rep(76), "%0\n"))
end
util.Base64Decode = host.decode_base64
util.SteamIDFrom64, util.SteamIDTo64 = host.steam_id_from_64, host.steam_id_to_64
function util.IsBinaryModuleInstalled() return false end
util.IsValidModel = host.is_model
util.IsValidProp = util.IsValidModel
function util.IsValidRagdoll() return false end
function util.PrecacheModel() end
util.PrecacheSound = util.PrecacheModel
function util.IsInWorld(pos) return host.is_in_world(pos[1], pos[2], pos[3]) end
-- There are no decals, no effects, no water and no sun in our world
function util.Decal() end
util.Effect, util.DecalEx, util.RemoveDecalsAt, util.BlastDamage = util.Decal, util.Decal, util.Decal, util.Decal
--- What an effect gets, which nobody sees here
local Effect, effect_values = host.new_kind("CEffectData", TYPE_EFFECTDATA), setmetatable({}, { __mode = "k" })
function EffectData()
	local data = setmetatable({}, Effect)
	effect_values[data] = {}
	return data
end
local EFFECT_VALUES = {
	Angles = function() return Angle() end, Attachment = 0, Color = 0, DamageType = 0, EntIndex = 0, Entity = function() return NULL end, Flags = 0,
	HitBox = 0, Magnitude = 0, MaterialIndex = 0, Normal = function() return Vector() end, Origin = function() return Vector() end, Radius = 0,
	Scale = 1, Start = function() return Vector() end, SurfaceProp = 0
}
for name, default in pairs(EFFECT_VALUES) do
	Effect["Get" .. name] = function(self)
		local value = effect_values[self][name]
		if value == nil then return isfunction(default) and default() or default end
		return value
	end
	Effect["Set" .. name] = function(self, value) effect_values[self][name] = value end
end

if SERVER then
	--- Nothing is drawn with them on the server, scripts only ask whether they are fine
	local IMaterial = host.new_kind("IMaterial", TYPE_MATERIAL)
	local materials = {}
	function Material(path)
		local key = path:lower()
		materials[key] = materials[key] or setmetatable({ name = key }, IMaterial)
		return materials[key]
	end
	function IMaterial:GetName() return self.name end
	function IMaterial:GetShader() return "VertexLitGeneric" end
	function IMaterial:IsError() return false end
	function IMaterial:__tostring() return "Material [" .. self.name .. "]" end
end
function util.PointContents() return CONTENTS_EMPTY end
function util.IsSkyboxVisibleFromPoint() return false end
function util.DistanceToLine(from, to, point)
	local line = to - from
	local length = line:Length()
	local along = length > 0 and math.Clamp((point - from):Dot(line) / length, 0, length) or 0
	local nearest = length > 0 and from + line * (along / length) or Vector(from)
	return point:Distance(nearest), nearest, along
end
function util.IntersectRayWithPlane(start, direction, origin, normal)
	local speed = direction:Dot(normal)
	if speed == 0 then return start:IsEqualTol(origin, 0) and Vector(start) or nil end
	local along = (origin - start):Dot(normal) / speed
	if along >= 0 then return start + direction * along end
end
function util.IntersectRayWithOBB(start, delta, origin, angles, mins, maxs)
	local x, y, z, nx, ny, nz, fraction = host.ray_box(start, delta, origin, angles, mins, maxs)
	if x then return Vector(x, y, z), Vector(nx, ny, nz), fraction end
end
function util.IsBoxIntersectingSphere(mins, maxs, center, radius)
	local distance = 0
	for i = 1, 3 do distance = distance + (center[i] - math.Clamp(center[i], mins[i], maxs[i])) ^ 2 end
	return distance <= radius * radius
end
function util.AimVector(angles, fov, x, y, width, height)
	local distance = width / (2 * math.tan(math.rad(fov) / 2)) * (4 / 3) / (width / height)
	return (angles:Forward() * distance + angles:Right() * (x - width / 2) + angles:Up() * (height / 2 - y)):GetNormalized()
end
-- Not the same numbers as in the game, but always the same ones for the same name
function util.SharedRandom(name, low, high, seed)
	return low + (high - low) * (tonumber(util.CRC(name .. ":" .. (seed or 0) .. ":" .. host.tick_count())) / 2 ^ 32)
end

--- JSON. Vectors, angles and keys that are numbers are texts in it

local JSON_LETTERS = { ['"'] = '\\"', ["\\"] = "\\\\", ["\n"] = "\\n", ["\r"] = "\\r", ["\t"] = "\\t", ["\b"] = "\\b", ["\f"] = "\\f" }
local function quote(text)
	return '"' .. text:gsub('[%c"\\]', function(letter) return JSON_LETTERS[letter] or ("\\u%04x"):format(letter:byte()) end) .. '"'
end
local function to_json(value, pretty, indent)
	local id = TypeID(value)
	if id == TYPE_NUMBER then
		if value ~= value or value == math.huge or value == -math.huge then return "null" end
		return value == math.floor(value) and math.abs(value) < 1e15 and ("%d"):format(value) or ("%.14g"):format(value)
	elseif id == TYPE_BOOL then return tostring(value)
	elseif id == TYPE_STRING then return quote(value)
	elseif id == TYPE_VECTOR then return ('"[%.14g %.14g %.14g]"'):format(value:Unpack())
	elseif id == TYPE_ANGLE then return ('"{%.14g %.14g %.14g}"'):format(value:Unpack())
	elseif id ~= TYPE_TABLE then return "null" end

	local parts, is_list = {}, next(value) ~= nil and table.IsSequential(value)
	local inner = indent .. "\t"
	if is_list then
		for i, item in ipairs(value) do parts[i] = to_json(item, pretty, inner) end
	else
		for key, item in pairs(value) do
			if isstring(key) or isnumber(key) then
				if isnumber(key) then key = ("%.14g"):format(key) end
				parts[#parts + 1] = quote(key) .. (pretty and ": " or ":") .. to_json(item, pretty, inner)
			end
		end
	end
	if #parts == 0 then return "[]" end
	local open, close = is_list and "[" or "{", is_list and "]" or "}"
	if not pretty then return open .. table.concat(parts, ",") .. close end
	return open .. "\n" .. inner .. table.concat(parts, ",\n" .. inner) .. "\n" .. indent .. close
end
function util.TableToJSON(t, pretty)
	if not istable(t) then error("bad argument #1 to 'TableToJSON' (table expected, got " .. type(t) .. ")", 2) end
	return to_json(t, pretty, "")
end

local NUMBERS = "([%-%d%.e+]+) ([%-%d%.e+]+) ([%-%d%.e+]+)"
local function convert_json(value)
	if isstring(value) then
		local x, y, z = value:match("^%[" .. NUMBERS .. "%]$")
		if x then return Vector(x, y, z) end
		x, y, z = value:match("^{" .. NUMBERS .. "}$")
		return x and Angle(x, y, z) or value
	elseif not istable(value) then return value end
	local result = {}
	for key, item in pairs(value) do result[tonumber(key) or key] = convert_json(item) end
	return result
end
function util.JSONToTable(text, _, ignore_conversions)
	local value = host.parse_json(text)
	if not istable(value) then return nil end
	return ignore_conversions and value or convert_json(value)
end

--- HTTP

function HTTP(request)
	local function failed(reason) if request.failed then request.failed(reason) end end
	local function success(code, body, headers) if request.success then request.success(code, body, headers) end end
	host.http_request(request.url, (request.method or "GET"):upper(), request.headers or {}, request.parameters or {}, request.body, request.type,
		request.timeout or 60, success, failed)
	return true
end
http = {}
function http.Fetch(url, success, failed, headers)
	HTTP { url = url, headers = headers, failed = failed, success = function(code, body, answer) if success then success(body, #body, answer, code) end end }
end
function http.Post(url, parameters, success, failed, headers)
	HTTP {
		url = url, method = "POST", parameters = parameters, headers = headers, failed = failed,
		success = function(code, body, answer) if success then success(body, #body, answer, code) end end
	}
end

--- The server

game = {
	SinglePlayer = function() return host.server_info("singleplayer") == 1 end,
	IsDedicated = function() return host.server_info("dedicated") == 1 end,
	MaxPlayers = function() return host.server_info("maxPlayers") end,
	GetMap = function() return host.server_info("map") end,
	GetMapVersion = function() return 1 end,
	GetIPAddress = function() return host.server_info("hostip") end,
	GetTimeScale = function() return 1 end, GetWindSpeed = function() return Vector() end,
	GetWorld = function() return Entity(0) end,
	-- No ammunition
	GetAmmoID = function() return -1 end, GetAmmoName = function() end, GetAmmoData = function() end, GetAmmoMax = function() return 0 end
}
engine = {
	TickCount = host.tick_count, TickInterval = host.tick_interval, AbsoluteFrameTime = host.frame_time,
	ServerFrameTime = function() return host.frame_time(), 0 end,
	ActiveGamemode = function() return host.server_info("gamemode"):lower() end,
	IsRecordingDemo = function() return false end
}
physenv = {
	GetLastSimulationTime = function() return 0 end,
	GetGravity = function() return Vector(0, 0, -GetConVarNumber("sv_gravity")) end,
	GetAirDensity = function() return GetConVarNumber("sv_air_density") end,
	GetPerformanceSettings = function()
		return {
			MaxFrictionMass = GetConVarNumber("sv_max_friction_mass"), MinFrictionMass = GetConVarNumber("sv_min_friction_mass"),
			MaxVelocity = GetConVarNumber("sv_speed_limit"), MaxAngularVelocity = GetConVarNumber("sv_ang_speed_limit")
		}
	end
}
system = {
	IsWindows = function() return true end, IsLinux = function() return false end, IsOSX = function() return false end,
	HasFocus = function() return true end
}
os = { time = host.os_time, clock = host.sys_time, date = host.os_date, difftime = function(a, b) return a - b end }

list = {}
local stored = {}
function list.GetForEdit(name) stored[name] = stored[name] or {} return stored[name] end
function list.Get(name) return table.Copy(list.GetForEdit(name)) end
function list.Set(name, key, value) list.GetForEdit(name)[key] = value end
function list.HasEntry(name, key) return stored[name] ~= nil and stored[name][key] ~= nil end
function list.Add(name, value) return table.insert(list.GetForEdit(name), value) end
for _, name in ipairs(host.seat_types) do list.Set("Vehicles", name, { Name = name, Class = "prop_vehicle_prisoner_pod" }) end
language = { GetPhrase = function(text) return text end, Add = function() end }
properties = { Add = function() end }
cleanup = { Add = function() end, Register = function() end }
undo = { Create = function() end, AddEntity = function() end, SetPlayer = function() end, Finish = function() end }

--- Sounds

local Sound = host.new_kind("CSoundPatch", TYPE_SOUND)
function CreateSound(ent, path)
	return setmetatable({ id = host.create_sound(ent:EntIndex(), path) }, Sound)
end
function Sound:Play() host.play_sound(self.id, 1, 100) end
function Sound:PlayEx(volume, pitch) host.play_sound(self.id, volume, pitch) end
function Sound:Stop() host.stop_sound(self.id, 0) end
function Sound:FadeOut(seconds) host.stop_sound(self.id, seconds) end
function Sound:ChangeVolume(volume, seconds) host.set_sound(self.id, "volume", volume, seconds) end
function Sound:ChangePitch(pitch, seconds) host.set_sound(self.id, "pitch", pitch, seconds) end
function Sound:SetSoundLevel(level) host.set_sound(self.id, "level", level) end
function Sound:SetDSP(dsp) host.set_sound(self.id, "dsp", dsp) end
function Sound:GetVolume() return host.get_sound(self.id, "volume") end
function Sound:GetPitch() return host.get_sound(self.id, "pitch") end
function Sound:GetSoundLevel() return host.get_sound(self.id, "level") end
function Sound:GetDSP() return host.get_sound(self.id, "dsp") end
function Sound:IsPlaying() return host.get_sound(self.id, "playing") end
sound = { GetProperties = function() end, Add = function() end }
-- Nobody knows how long a sound is before it is loaded
function SoundDuration() return 0 end

local Filter = host.new_kind("CRecipientFilter", TYPE_RECIPIENTFILTER)
function RecipientFilter() return setmetatable({ players = {} }, Filter) end
function Filter:AddPlayer(ply) self.players[ply] = true end
function Filter:RemovePlayer(ply) self.players[ply] = nil end
function Filter:AddAllPlayers() for _, ply in ipairs(player.GetAll()) do self.players[ply] = true end end
function Filter:RemoveAllPlayers() self.players = {} end
function Filter:GetPlayers() return table.GetKeys(self.players) end
function Filter:GetCount() return table.Count(self.players) end
`,oa=String.raw`
local host = ...
local raw_type, getmeta, setmeta, rawget, rawset = type, debug.getmetatable, setmetatable, rawget, rawset
local tonumber, floor, sqrt, abs, max, min = tonumber, math.floor, math.sqrt, math.abs, math.max, math.min
local sin, cos, rad, deg, atan2, random = math.sin, math.cos, math.rad, math.deg, math.atan2, math.random
local format = string.format

local TYPE_IDS = {
	["nil"] = TYPE_NIL, boolean = TYPE_BOOL, number = TYPE_NUMBER, string = TYPE_STRING, table = TYPE_TABLE,
	["function"] = TYPE_FUNCTION, userdata = TYPE_USERDATA, thread = TYPE_THREAD
}

local metas = {} -- name -> metatable
local names, ids = {}, {} -- metatable -> what type() and TypeID() give

function FindMetaTable(name) return metas[name] end
function RegisterMetaTable(name, meta) metas[name] = meta end

--- A new kind of values. Without an id it is a table for type(), as Color is.
function host.new_kind(name, id)
	local meta = { MetaName = name, MetaID = id }
	meta.__index = meta
	metas[name] = meta
	if id then names[meta], ids[meta] = name, id end
	return meta
end

--- A value keeps its kind when a script gives it a metatable of its own, as Starfall does it with holograms of the client
local raw_set = debug.setmetatable
function debug.setmetatable(value, meta)
	local old = raw_type(value) == "table" and getmeta(value)
	if old and ids[old] and meta and not ids[meta] then names[meta], ids[meta] = names[old], ids[old] end
	return raw_set(value, meta)
end

function type(...)
	if select("#", ...) == 0 then error("bad argument #1 to 'type' (value expected)", 2) end
	local value = ...
	local kind = raw_type(value)
	return kind == "table" and names[getmeta(value)] or kind
end

function TypeID(value)
	local kind = raw_type(value)
	return kind == "table" and ids[getmeta(value)] or TYPE_IDS[kind]
end

local TypeID = TypeID
function isnumber(value) return raw_type(value) == "number" end
function isstring(value) return raw_type(value) == "string" end
function isbool(value) return raw_type(value) == "boolean" end
function isfunction(value) return raw_type(value) == "function" end
function istable(value) return TypeID(value) == TYPE_TABLE end
function isentity(value) return TypeID(value) == TYPE_ENTITY end
function isvector(value) return TypeID(value) == TYPE_VECTOR end
function isangle(value) return TypeID(value) == TYPE_ANGLE end
function ismatrix(value) return TypeID(value) == TYPE_MATRIX end
function ispanel(value) return TypeID(value) == TYPE_PANEL end
IsEntity = isentity

--- Vectors and angles: three numbers, which have names too
local function triple_kind(name, id, axes, text)
	local meta = host.new_kind(name, id)

	local function create(a, b, c)
		if raw_type(a) == "table" then return setmeta({ a[1] or 0, a[2] or 0, a[3] or 0 }, meta) end
		if raw_type(a) == "string" and b == nil then a, b, c = a:match("(%S+)%s+(%S+)%s+(%S+)") end
		return setmeta({ tonumber(a) or 0, tonumber(b) or 0, tonumber(c) or 0 }, meta)
	end

	function meta.__index(self, key)
		local axis = axes[key]
		if axis then return rawget(self, axis) end
		return meta[key]
	end
	function meta.__newindex(self, key, value)
		local axis = axes[key]
		if not axis then error("A " .. name .. " has no field '" .. tostring(key) .. "'", 2) end
		rawset(self, axis, tonumber(value) or 0)
	end
	function meta.__tostring(self) return format(text, self[1], self[2], self[3]) end
	function meta.__eq(a, b) return a[1] == b[1] and a[2] == b[2] and a[3] == b[3] end
	function meta.__unm(a) return create(-a[1], -a[2], -a[3]) end
	function meta.__add(a, b) return create(a[1] + b[1], a[2] + b[2], a[3] + b[3]) end
	function meta.__sub(a, b) return create(a[1] - b[1], a[2] - b[2], a[3] - b[3]) end
	function meta.__mul(a, b)
		if raw_type(a) == "number" then a, b = b, a end
		if raw_type(b) == "number" then return create(a[1] * b, a[2] * b, a[3] * b) end
		return create(a[1] * b[1], a[2] * b[2], a[3] * b[3])
	end
	function meta.__div(a, b)
		if raw_type(b) == "number" then return create(a[1] / b, a[2] / b, a[3] / b) end
		return create(a[1] / b[1], a[2] / b[2], a[3] / b[3])
	end

	function meta:Unpack() return self[1], self[2], self[3] end
	function meta:SetUnpacked(a, b, c) self[1], self[2], self[3] = a, b, c end
	function meta:Set(other) self[1], self[2], self[3] = other[1], other[2], other[3] end
	function meta:Add(other) self[1], self[2], self[3] = self[1] + other[1], self[2] + other[2], self[3] + other[3] end
	function meta:Sub(other) self[1], self[2], self[3] = self[1] - other[1], self[2] - other[2], self[3] - other[3] end
	function meta:Mul(by) self:Set(self * by) end
	function meta:Div(by) self:Set(self / by) end
	function meta:Zero() self[1], self[2], self[3] = 0, 0, 0 end
	function meta:ToTable() return { self[1], self[2], self[3] } end
	function meta:IsZero() return self[1] == 0 and self[2] == 0 and self[3] == 0 end
	function meta:IsEqualTol(other, tolerance)
		return abs(self[1] - other[1]) <= tolerance and abs(self[2] - other[2]) <= tolerance and abs(self[3] - other[3]) <= tolerance
	end
	function meta:Random(from, to)
		from, to = from or -1, to or 1
		for i = 1, 3 do self[i] = from + random() * (to - from) end
	end
	return meta, create
end

local V, Ang
V, Vector = triple_kind("Vector", TYPE_VECTOR, { x = 1, y = 2, z = 3 }, "%f %f %f")
Ang, Angle = triple_kind("Angle", TYPE_ANGLE, { p = 1, y = 2, r = 3, pitch = 1, yaw = 2, roll = 3, x = 1, z = 3 }, "%.3f %.3f %.3f")
local Vector, Angle = Vector, Angle

--- The axes of an angle as in js/libs/transform.js: forward, left and up
local function get_axes(angle)
	local p, y, r = rad(angle[1]), rad(angle[2]), rad(angle[3])
	local sp, cp, sy, cy, sr, cr = sin(p), cos(p), sin(y), cos(y), sin(r), cos(r)
	return cp * cy, cp * sy, -sp,
		sr * sp * cy - cr * sy, sr * sp * sy + cr * cy, sr * cp,
		cr * sp * cy + sr * sy, cr * sp * sy - sr * cy, cr * cp
end

--- The other way round
local function get_angles(fx, fy, fz, lx, ly, lz, ux, uy, uz)
	local flat = sqrt(fx * fx + fy * fy)
	local pitch = deg(atan2(-fz, flat))
	if flat > 0.001 then return pitch, deg(atan2(fy, fx)), deg(atan2(lz, uz)) end
	return pitch, deg(atan2(-lx, ly)), 0
end

local function rotate(x, y, z, ...)
	local fx, fy, fz, lx, ly, lz, ux, uy, uz = ...
	return fx * x + lx * y + ux * z, fy * x + ly * y + uy * z, fz * x + lz * y + uz * z
end

local function unrotate(x, y, z, ...)
	local fx, fy, fz, lx, ly, lz, ux, uy, uz = ...
	return fx * x + fy * y + fz * z, lx * x + ly * y + lz * z, ux * x + uy * y + uz * z
end

local function rotate_axes(turn, angle, outer)
	local fx, fy, fz, lx, ly, lz, ux, uy, uz = get_axes(angle)
	fx, fy, fz = turn(fx, fy, fz, get_axes(outer))
	lx, ly, lz = turn(lx, ly, lz, get_axes(outer))
	return Angle(get_angles(fx, fy, fz, lx, ly, lz, turn(ux, uy, uz, get_axes(outer))))
end

function LocalToWorld(pos, ang, origin, angles)
	local world = Vector(rotate(pos[1], pos[2], pos[3], get_axes(angles)))
	world:Add(origin)
	return world, rotate_axes(rotate, ang, angles)
end

function WorldToLocal(pos, ang, origin, angles)
	local x, y, z = pos[1] - origin[1], pos[2] - origin[2], pos[3] - origin[3]
	return Vector(unrotate(x, y, z, get_axes(angles))), rotate_axes(unrotate, ang, angles)
end

function V:LengthSqr() return self[1] * self[1] + self[2] * self[2] + self[3] * self[3] end
function V:Length() return sqrt(self:LengthSqr()) end
function V:Length2DSqr() return self[1] * self[1] + self[2] * self[2] end
function V:Length2D() return sqrt(self:Length2DSqr()) end
function V:Dot(other) return self[1] * other[1] + self[2] * other[2] + self[3] * other[3] end
V.DotProduct = V.Dot
function V:Cross(o)
	return Vector(self[2] * o[3] - self[3] * o[2], self[3] * o[1] - self[1] * o[3], self[1] * o[2] - self[2] * o[1])
end
function V:DistToSqr(other) return (self - other):LengthSqr() end
function V:Distance(other) return (self - other):Length() end
function V:Distance2DSqr(other) return (self - other):Length2DSqr() end
function V:Distance2D(other) return (self - other):Length2D() end
function V:GetNormalized()
	local length = self:Length()
	if length == 0 then return Vector() end
	return self / length
end
V.GetNormal = V.GetNormalized
function V:Normalize()
	local length = self:Length()
	self:Set(self:GetNormalized())
	return length
end
function V:Negate() self:Set(-self) end
function V:GetNegated() return -self end
function V:Rotate(angle) self:SetUnpacked(rotate(self[1], self[2], self[3], get_axes(angle))) end
function V:Angle()
	local x, y, z = self[1], self[2], self[3]
	if x == 0 and y == 0 then return Angle(z > 0 and 270 or 90, 0, 0) end
	return Angle(deg(atan2(-z, sqrt(x * x + y * y))) % 360, deg(atan2(y, x)) % 360, 0)
end
function V:AngleEx(up)
	local f = self:GetNormalized()
	local l = up:Cross(f)
	if l:LengthSqr() < 1e-12 then return self:Angle() end
	l:Normalize()
	local u = f:Cross(l)
	return Angle(get_angles(f[1], f[2], f[3], l[1], l[2], l[3], u[1], u[2], u[3]))
end
function V:WithinAABox(a, b)
	for i = 1, 3 do
		if self[i] < min(a[i], b[i]) or self[i] > max(a[i], b[i]) then return false end
	end
	return true
end
function V:ToColor() return Color(self[1] * 255, self[2] * 255, self[3] * 255) end

function OrderVectors(a, b)
	for i = 1, 3 do a[i], b[i] = min(a[i], b[i]), max(a[i], b[i]) end
end

function Ang:Forward() local x, y, z = get_axes(self) return Vector(x, y, z) end
function Ang:Right() local _, _, _, x, y, z = get_axes(self) return Vector(-x, -y, -z) end
function Ang:Up() return Vector(select(7, get_axes(self))) end
function Ang:Normalize() for i = 1, 3 do self[i] = math.NormalizeAngle(self[i]) end end
function Ang:SnapTo(axis, step) self[axis] = math.Round(self[axis] / step) * step return self end

--- A vector after a turn around a normal
local function turn_around(x, y, z, axis, angle)
	local ax, ay, az, s, c = axis[1], axis[2], axis[3], sin(angle), cos(angle)
	local along = (ax * x + ay * y + az * z) * (1 - c)
	return x * c + (ay * z - az * y) * s + ax * along, y * c + (az * x - ax * z) * s + ay * along, z * c + (ax * y - ay * x) * s + az * along
end
function Ang:RotateAroundAxis(axis, degrees)
	local normal, angle = axis:GetNormalized(), rad(degrees)
	local fx, fy, fz, lx, ly, lz, ux, uy, uz = get_axes(self)
	fx, fy, fz = turn_around(fx, fy, fz, normal, angle)
	lx, ly, lz = turn_around(lx, ly, lz, normal, angle)
	self:SetUnpacked(get_angles(fx, fy, fz, lx, ly, lz, turn_around(ux, uy, uz, normal, angle)))
end

function Lerp(t, from, to)
	if t > 1 then return to end
	if t < 0 then return from end
	return from + (to - from) * t
end
function LerpVector(t, from, to) return from + (to - from) * t end
function LerpAngle(t, from, to)
	local result = Angle()
	for i = 1, 3 do result[i] = math.NormalizeAngle(from[i] + math.NormalizeAngle(to[i] - from[i]) * t) end
	return result
end
function VectorRand(from, to) local v = Vector() v:Random(from, to) return v end
function AngleRand(from, to) return Angle(math.Rand(from or -90, to or 90), math.Rand(from or -180, to or 180), math.Rand(from or -180, to or 180)) end

--- Colors

local C = host.new_kind("Color")
local function part(value) return min(tonumber(value) or 0, 255) end
function Color(r, g, b, a)
	return setmeta({ r = part(r), g = part(g), b = part(b), a = part(a or 255) }, C)
end
function IsColor(value) return raw_type(value) == "table" and getmeta(value) == C end
function ColorAlpha(color, alpha) return Color(color.r, color.g, color.b, alpha) end
function C:__tostring() return format("%d %d %d %d", self.r, self.g, self.b, self.a) end
function C.__eq(a, b) return a.r == b.r and a.g == b.g and a.b == b.b and a.a == b.a end
function C:Unpack() return self.r, self.g, self.b, self.a end
function C:SetUnpacked(r, g, b, a) self.r, self.g, self.b, self.a = r or 255, g or 255, b or 255, a or 255 end
function C:ToTable() return { self.r, self.g, self.b, self.a } end
function C:ToVector() return Vector(self.r / 255, self.g / 255, self.b / 255) end
function C:Lerp(to, t)
	return Color(Lerp(t, self.r, to.r), Lerp(t, self.g, to.g), Lerp(t, self.b, to.b), Lerp(t, self.a, to.a))
end

--- Hue in degrees, the largest and the smallest part from 0 to 1
local function get_hue(color)
	local r, g, b = color.r / 255, color.g / 255, color.b / 255
	local high, low = max(r, g, b), min(r, g, b)
	local range, hue = high - low, 0
	if range > 0 then
		if high == r then hue = (g - b) / range % 6
		elseif high == g then hue = (b - r) / range + 2
		else hue = (r - g) / range + 4 end
	end
	return hue * 60, high, low
end
local function from_hue(hue, chroma, low)
	hue = hue % 360 / 60
	local second = chroma * (1 - abs(hue % 2 - 1))
	local r, g, b = 0, 0, 0
	if hue < 1 then r, g = chroma, second elseif hue < 2 then r, g = second, chroma
	elseif hue < 3 then g, b = chroma, second elseif hue < 4 then g, b = second, chroma
	elseif hue < 5 then r, b = second, chroma else r, b = chroma, second end
	return Color(floor((r + low) * 255), floor((g + low) * 255), floor((b + low) * 255))
end
function ColorToHSV(color)
	local hue, high, low = get_hue(color)
	return hue, high > 0 and (high - low) / high or 0, high
end
function ColorToHSL(color)
	local hue, high, low = get_hue(color)
	local light = (high + low) / 2
	return hue, high > low and (high - low) / (1 - abs(2 * light - 1)) or 0, light
end
function HSVToColor(hue, saturation, value)
	local chroma = value * saturation
	return from_hue(hue, chroma, value - chroma)
end
function HSLToColor(hue, saturation, light)
	local chroma = (1 - abs(2 * light - 1)) * saturation
	return from_hue(hue, chroma, light - chroma / 2)
end
function C:ToHSV() return ColorToHSV(self) end
function C:ToHSL() return ColorToHSL(self) end

--- Matrices of 4 x 4, row after row: m[1] to m[16]

local M = host.new_kind("VMatrix", TYPE_MATRIX)
local IDENTITY = { 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 }

function Matrix(data)
	local m = {}
	for i = 1, 16 do
		if data == nil then m[i] = IDENTITY[i]
		elseif getmeta(data) == M then m[i] = data[i]
		else m[i] = data[floor((i - 1) / 4) + 1][(i - 1) % 4 + 1] end
	end
	return setmeta(m, M)
end
local function check_field(row, column)
	if not (row >= 1 and row <= 4 and column >= 1 and column <= 4) then error("Row or column of a matrix out of bounds", 3) end
	return (floor(row) - 1) * 4 + floor(column)
end
function M:GetField(row, column) return self[check_field(row, column)] end
function M:SetField(row, column, value) self[check_field(row, column)] = value end
function M:Unpack() return unpack(self, 1, 16) end
function M:SetUnpacked(...) for i = 1, 16 do self[i] = tonumber((select(i, ...))) or 0 end end
function M:Set(other) for i = 1, 16 do self[i] = other[i] end end
function M:Identity() for i = 1, 16 do self[i] = IDENTITY[i] end end
function M:Zero() for i = 1, 16 do self[i] = 0 end end
function M:ToTable()
	local rows = {}
	for row = 1, 4 do rows[row] = { unpack(self, row * 4 - 3, row * 4) } end
	return rows
end
function M.__eq(a, b)
	for i = 1, 16 do if a[i] ~= b[i] then return false end end
	return true
end
function M:IsIdentity() return self == Matrix() end
function M:IsZero()
	for i = 1, 16 do if self[i] ~= 0 then return false end end
	return true
end
function M:__tostring()
	return format(("[%f,\t%f,\t%f,\t%f]\n"):rep(4):sub(1, -2), self:Unpack())
end

local function each(a, b, join)
	local m = {}
	for i = 1, 16 do m[i] = join(a[i], b[i]) end
	return setmeta(m, M)
end
function M.__add(a, b) return each(a, b, function(x, y) return x + y end) end
function M.__sub(a, b) return each(a, b, function(x, y) return x - y end) end
function M.__unm(a) return each(a, a, function(x) return -x end) end
function M.__mul(a, b)
	if getmeta(b) == V then
		local x, y, z = b[1], b[2], b[3]
		return Vector(a[1] * x + a[2] * y + a[3] * z + a[4], a[5] * x + a[6] * y + a[7] * z + a[8], a[9] * x + a[10] * y + a[11] * z + a[12])
	end
	local m = {}
	for row = 0, 12, 4 do
		for column = 1, 4 do
			m[row + column] = a[row + 1] * b[column] + a[row + 2] * b[column + 4] + a[row + 3] * b[column + 8] + a[row + 4] * b[column + 12]
		end
	end
	return setmeta(m, M)
end

local function get_column(m, n) return Vector(m[n], m[n + 4], m[n + 8]) end
local function set_column(m, n, v) m[n], m[n + 4], m[n + 8] = v[1], v[2], v[3] end
function M:GetForward() return get_column(self, 1) end
function M:GetRight() return -get_column(self, 2) end
function M:GetUp() return get_column(self, 3) end
function M:GetTranslation() return get_column(self, 4) end
function M:SetForward(v) set_column(self, 1, v) end
function M:SetRight(v) set_column(self, 2, -v) end
function M:SetUp(v) set_column(self, 3, v) end
function M:SetTranslation(v) set_column(self, 4, v) end
function M:GetScale() return Vector(get_column(self, 1):Length(), get_column(self, 2):Length(), get_column(self, 3):Length()) end
function M:SetScale(scale)
	for n = 1, 3 do set_column(self, n, get_column(self, n):GetNormalized() * scale[n]) end
end
function M:GetAngles()
	local f, l, u = get_column(self, 1), get_column(self, 2), get_column(self, 3)
	return Angle(get_angles(f[1], f[2], f[3], l[1], l[2], l[3], u[1], u[2], u[3]))
end
function M:SetAngles(angle)
	self[1], self[5], self[9], self[2], self[6], self[10], self[3], self[7], self[11] = get_axes(angle)
end
function M:Translate(v)
	local move = Matrix()
	move:SetTranslation(v)
	self:Set(self * move)
end
function M:Rotate(angle)
	local turn = Matrix()
	turn:SetAngles(angle)
	self:Set(self * turn)
end
function M:Scale(v) for n = 1, 3 do set_column(self, n, get_column(self, n) * v[n]) end end
function M:ScaleTranslation(by) set_column(self, 4, get_column(self, 4) * by) end
function M:IsRotationMatrix()
	local f, l, u = get_column(self, 1), get_column(self, 2), get_column(self, 3)
	return abs(f:Dot(l)) < 0.01 and abs(f:Dot(u)) < 0.01 and abs(l:Dot(u)) < 0.01
		and abs(f:Length() - 1) < 0.01 and abs(l:Length() - 1) < 0.01 and abs(u:Length() - 1) < 0.01
end
--- Gauss-Jordan, false if it has no inverse
function M:Invert()
	local a, b = Matrix(self), Matrix()
	for column = 1, 4 do
		local best = column
		for row = column + 1, 4 do
			if abs(a[row * 4 - 4 + column]) > abs(a[best * 4 - 4 + column]) then best = row end
		end
		local pivot = a[best * 4 - 4 + column]
		if abs(pivot) < 1e-20 then return false end
		for i = 1, 4 do
			local from, to = best * 4 - 4 + i, column * 4 - 4 + i
			a[from], a[to] = a[to], a[from]
			b[from], b[to] = b[to], b[from]
			a[to], b[to] = a[to] / pivot, b[to] / pivot
		end
		for row = 1, 4 do
			local by = a[row * 4 - 4 + column]
			if row ~= column and by ~= 0 then
				for i = 1, 4 do
					a[row * 4 - 4 + i] = a[row * 4 - 4 + i] - a[column * 4 - 4 + i] * by
					b[row * 4 - 4 + i] = b[row * 4 - 4 + i] - b[column * 4 - 4 + i] * by
				end
			end
		end
	end
	self:Set(b)
	return true
end
function M:GetInverse()
	local m = Matrix(self)
	return m:Invert() and m or nil
end
function M:GetInverseTR()
	local m = Matrix()
	for n = 1, 3 do m[n * 4 - 3], m[n * 4 - 2], m[n * 4 - 1] = self[n], self[n + 4], self[n + 8] end
	m:SetTranslation(-(m * get_column(self, 4)))
	return m
end
function M:InvertTR() self:Set(self:GetInverseTR()) end
M.GetTransposed = function(self)
	local m = Matrix()
	for i = 1, 16 do m[i] = self[(i - 1) % 4 * 4 + floor((i - 1) / 4) + 1] end
	return m
end
`,sa=String.raw`
local host = ...
if not SERVER then return end
local ipairs, pairs, rawget, setmetatable = ipairs, pairs, rawget, setmetatable
local id, to_entity, get_fields = host.id, host.to_entity, host.get_fields
local Vector, Angle = Vector, Angle

--- Values

local unpack_value
local UNPACK = {
	v = function(value) return Vector(value[2], value[3], value[4]) end,
	a = function(value) return Angle(value[2], value[3], value[4]) end,
	xv2 = function(value) return { value[2], value[3] } end,
	xv4 = function(value) return { value[2], value[3], value[4], value[5] } end,
	e = function(value) return to_entity(value[2]) end,
	r = function(value)
		local list = {}
		for _, item in ipairs(value[2]) do list[item[1]] = unpack_value(item[2]) end
		return list
	end,
	t = function(value)
		local result = { istable = true, size = 0, n = {}, ntypes = {}, s = {}, stypes = {} }
		for part, name in ipairs({ "n", "s" }) do
			for _, item in ipairs(value[part + 1]) do
				result[name][item[1]], result[name .. "types"][item[1]] = unpack_value(item[3]), item[2]
				result.size = result.size + 1
			end
		end
		-- Newer versions of Wiremod have a class for tables of E2
		return WireLib.E2Table and setmetatable(result, WireLib.E2Table) or result
	end
}
local function unpack_numbers(value) return { select(2, unpack(value)) } end
for _, kind in ipairs({ "c", "q", "m", "xm2", "xm4" }) do UNPACK[kind] = unpack_numbers end
function unpack_value(value)
	if not istable(value) then return value end
	return UNPACK[value[1]](value)
end
local EMPTY = {
	NORMAL = function() return 0 end, STRING = function() return "" end, VECTOR = function() return Vector() end, VECTOR2 = function() return { 0, 0 } end,
	ANGLE = function() return Angle() end, ENTITY = function() return NULL end, WIRELINK = function() return NULL end, ARRAY = function() return {} end,
	TABLE = function() return UNPACK.t({ "t", {}, {} }) end
}

local pack_value
local function guess_type(value)
	if isnumber(value) then return "n" elseif isstring(value) then return "s" elseif isvector(value) then return "v" elseif isangle(value) then return "a"
	elseif isentity(value) then return "e" elseif istable(value) then return #value == 2 and isnumber(value[1]) and "xv2" or value.stypes and "t" or "r" end
end
local function pack_entity(ent) return isentity(ent) and ent:IsValid() and ent:EntIndex() or nil end
local PACK = {
	e = pack_entity, xwl = pack_entity,
	r = function(list, parents)
		local items = {}
		for i, item in pairs(list) do
			if isnumber(i) and i >= 0 and i % 1 == 0 then
				local kind = guess_type(item)
				items[i] = { kind or "n", pack_value(kind or "n", item, parents) }
			end
		end
		return items
	end,
	t = function(value, parents)
		local items = {}
		for _, name in ipairs({ "n", "s" }) do
			for key, kind in pairs(value[name .. "types"]) do items[#items + 1] = { key, kind, (pack_value(kind, value[name][key], parents)) } end
		end
		return items
	end
}
-- One that is inside of itself is empty there
function pack_value(kind, value, parents)
	local pack = PACK[kind]
	if not pack or not istable(value) or kind == "e" or kind == "xwl" then
		if pack then return pack(value) end
		return value
	end
	parents = parents or {}
	if parents[value] then return {} end
	parents[value] = true
	local packed = pack(value, parents)
	parents[value] = nil
	return packed
end
local KINDS = { ENTITY = "e", WIRELINK = "xwl", ARRAY = "r", TABLE = "t" }

--- Ports: a list stays the same table as long as the entity has these ports, their values and wires are always read anew

-- With the ports of Wiremod itself (use_ports() below) an array or a table on a wire is the same one for all chips, as in the game, and not a copy for each
local lists_by_stamp -- number in JavaScript -> list
local function read_list(port, kind)
	local index = id(port.Entity)
	local stamp = host.port_stamp(index, kind, port.Name)
	if not stamp then return nil end
	local list = lists_by_stamp[stamp]
	if not list then
		list = unpack_value(host.read_port(index, kind, port.Name))
		lists_by_stamp[stamp] = list
	end
	return list
end
local function read_port(port, kind)
	local value
	if lists_by_stamp and (port.Type == "ARRAY" or port.Type == "TABLE") then value = read_list(port, kind) end
	if value == nil then value = unpack_value(host.read_port(id(port.Entity), kind, port.Name)) end
	if value ~= nil then return value end
	if EMPTY[port.Type] then return EMPTY[port.Type]() end
	local data_type = WireLib.DT and WireLib.DT[port.Type]
	return data_type and data_type.Zero() or nil
end
local INPUT, OUTPUT = {}, {}
function INPUT:__index(key)
	if key == "Value" then return read_port(self, "inputs") end
	if key == "Src" then return to_entity((host.port_source(id(rawget(self, "Entity")), rawget(self, "Name")))) end
	if key == "SrcId" then return (select(2, host.port_source(id(rawget(self, "Entity")), rawget(self, "Name")))) end
end
function OUTPUT:__index(key)
	if key == "Value" then return read_port(self, "outputs") end
	if key ~= "Connected" then return nil end
	local connected = {}
	for i, target in ipairs(host.port_targets(id(rawget(self, "Entity")), rawget(self, "Name"))) do
		connected[i] = { Entity = to_entity(target[1]), Name = target[2] }
	end
	return connected
end

local lists = { inputs = {}, outputs = {} } -- number of an entity -> name -> port
local function get_ports(index, kind, meta)
	local list = host.list_ports(index, kind)
	if not list then return nil end
	if list ~= true then
		local ports, ent = {}, to_entity(index)
		for i, item in ipairs(list) do ports[item[1]] = setmetatable({ Entity = ent, Name = item[1], Type = item[2], Num = i }, meta) end
		lists[kind][index] = ports
	end
	return lists[kind][index]
end
hook.Add("EntityRemoved", "WireLib.Ports", function(ent)
	local index = ent:EntIndex()
	lists.inputs[index], lists.outputs[index] = nil, nil
end)

--- Fields that an entity has without a code of its own for them

local function read_cell(ent, address) return host.read_cell(id(ent), address) end
local function write_cell(ent, address, value) return host.write_cell(id(ent), address, value) end
host.live_fields.Inputs = function(index) return get_ports(index, "inputs", INPUT) end
host.live_fields.Outputs = function(index) return get_ports(index, "outputs", OUTPUT) end
host.live_fields.ReadCell = function(index) return host.has_cells(index, "readCell") and read_cell or nil end
host.live_fields.WriteCell = function(index) return host.has_cells(index, "writeCell") and write_cell or nil end
host.live_fields.IsWire = function(index) return host.is_wired_entity(index) or nil end
host.live_fields.extended = function(index) return host.has_wirelink(index) or nil end

-- The name of a component is the one that the whole world knows
local E = FindMetaTable("Entity")
local get_text, set_text = E.GetNW2String, E.SetNW2String
function E:GetNW2String(key, default)
	if key ~= "WireName" then return get_text(self, key, default) end
	local name = host.get_field(id(self), "wireName")
	if name ~= nil then return name end
	return default
end
function E:SetNW2String(key, value)
	if key ~= "WireName" then return set_text(self, key, value) end
	host.set_field(id(self), "wireName", value)
end

--- What the world wants of entities with code in Lua

function host.trigger_input(index, name)
	local ent = to_entity(index)
	local fields = get_fields(ent)
	local trigger = fields and rawget(fields, "TriggerInput")
	if trigger and fields.Inputs[name] then trigger(ent, name, fields.Inputs[name].Value) end
end
local function call_cell(index, method, ...)
	local ent = to_entity(index)
	local fields = get_fields(ent)
	local fn = fields and rawget(fields, method)
	if fn then return fn(ent, ...) end
end
function host.call_read_cell(index, address) return call_cell(index, "ReadCell", address) end
function host.call_write_cell(index, address, value) return call_cell(index, "WriteCell", address, value) end

--- WireLib

WireLib = {}
-- Names can have a hint and a type: "User (Who uses it) [ENTITY]"
local function adjust(ent, kind, names, types)
	local plain, kinds = {}, {}
	for i, text in ipairs(names) do
		local rest, name_type = text:match("^(.+) %[(.+)%]$")
		rest = rest or text
		plain[i], kinds[i] = rest:match("^(.+) %(.*%)$") or rest, name_type or types and types[i] or "NORMAL"
	end
	host.adjust_ports(id(ent), kind, plain, kinds)
end
function WireLib.AdjustSpecialInputs(ent, names, types)
	adjust(ent, "inputs", names, types)
	return get_ports(id(ent), "inputs", INPUT)
end
function WireLib.AdjustSpecialOutputs(ent, names, types)
	adjust(ent, "outputs", names, types)
	return get_ports(id(ent), "outputs", OUTPUT)
end
WireLib.CreateSpecialInputs, WireLib.CreateSpecialOutputs = WireLib.AdjustSpecialInputs, WireLib.AdjustSpecialOutputs
function WireLib.AdjustInputs(ent, names) return WireLib.AdjustSpecialInputs(ent, names) end
function WireLib.AdjustOutputs(ent, names) return WireLib.AdjustSpecialOutputs(ent, names) end
WireLib.CreateInputs, WireLib.CreateOutputs = WireLib.AdjustInputs, WireLib.AdjustOutputs

function WireLib.TriggerInput(ent, name, value)
	local port = ent.Inputs and ent.Inputs[name]
	if port then host.trigger_input_of(id(ent), name, pack_value(KINDS[port.Type], value)) end
end
function WireLib.TriggerOutput(ent, name, value)
	local port = ent.Outputs and ent.Outputs[name]
	if port then host.trigger_output(id(ent), name, pack_value(KINDS[port.Type], value)) end
end
Wire_TriggerOutput = WireLib.TriggerOutput

local links = {} -- of a player: the input that the next output is for
function WireLib.Link_Start(key, ent, _, name) links[key] = { ent, name } end
function WireLib.Link_End(key, ent, _, name)
	local link = links[key]
	links[key] = nil
	if link and link[1]:IsValid() then host.create_wire(id(link[1]), link[2], id(ent), name) end
end
function WireLib.Link_Clear(ent, name) host.delete_wire(id(ent), name) end
function WireLib.CreateWirelinkOutput(_, ent) host.create_special_output(id(ent), "wirelink") end
function WireLib.CreateEntityOutput(_, ent) host.create_special_output(id(ent), "entity") end

local uuid = ("xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx"):gsub("x", function() return ("%x"):format(math.random(0, 15)) end)
function WireLib.GetServerUUID() return uuid end
function WireLib.BuildDupeInfo() return {} end -- blueprints have the wires
function WireLib.ApplyDupeInfo() end

--- Wiremod itself has more of WireLib than what is above, but its ports and wires would be others than those of the world. So its files are loaded first,
--- and then this puts the functions from above into it again. What the world does by itself does nothing

local own = {}
for name, fn in pairs(WireLib) do own[name] = fn end
own.GetServerUUID = nil
for name in ("Remove Restored RetypeInputs RetypeOutputs DisconnectOutput RefreshSpecialOutputs Link_Node Link_Cancel _SetInputs _SetOutputs _SetLink"):gmatch("%S+") do
	own[name] = function() end
end
-- A value of another type becomes an empty one
local function validate(port, value)
	local data_type = WireLib.DT[port.Type]
	if data_type and not data_type.Validator(value) then return data_type.Zero() end
	return value
end
function own.TriggerInput(ent, name, value)
	local port = IsValid(ent) and ent.Inputs and ent.Inputs[name]
	if port then host.trigger_input_of(id(ent), name, pack_value(KINDS[port.Type], validate(port, value))) end
end
function own.TriggerOutput(ent, name, value)
	local port = IsValid(ent) and ent.Outputs and ent.Outputs[name]
	if not port then return end
	value = validate(port, value)
	local is_list = port.Type == "ARRAY" or port.Type == "TABLE"
	host.trigger_output(id(ent), name, pack_value(KINDS[port.Type], value), is_list and host.keep_list(value) or nil)
end
function host.use_ports()
	lists_by_stamp = setmetatable({}, { __mode = "v" })
	for name, fn in pairs(own) do
		WireLib[name] = fn
		-- Older classes call them by these names
		if _G["Wire_" .. name] then _G["Wire_" .. name] = fn end
	end
	host.fixed_fields.Inputs, host.fixed_fields.Outputs = true, true
end
-- A function that JavaScript gets is never forgotten, so there is only one
local kept
local function keep(stamp) lists_by_stamp[stamp] = kept end
function host.keep_list(value)
	kept = value
	return keep
end
host.pack_value, host.unpack_value = pack_value, unpack_value
`,z=new DataView(new ArrayBuffer(8)),ca=e(e=>typeof e==`string`?D(e):e,`toBytes`),B=new WeakMap,V=new WeakSet,NetWriter=class{constructor(e){T(this,V),O(this,B,new Uint8Array(64)),C(this,`bits`,0),this.name=e}get bytes(){return j(B,this).slice(0,Math.ceil(this.bits/8))}writeUInt(e,t){if(!(t>=1&&t<=32))throw RangeError(`The number of bits has to be from 1 to 32.`);A(V,this,_reserve).call(this,t);let n=t<32?Math.trunc(Number(e)||0)>>>0&2**t-1:Math.trunc(Number(e)||0)>>>0;for(let e=t;e>0;){let t=this.bits&7,r=Math.min(8-t,e);j(B,this)[this.bits>>3]|=(n&(1<<r)-1)<<t,n>>>=r,this.bits+=r,e-=r}}writeFloat(e){z.setFloat32(0,e,!0),this.writeUInt(z.getUint32(0,!0),32)}writeDouble(e){z.setFloat64(0,e,!0),A(V,this,_writeBoth).call(this)}writeUInt64(e){z.setBigUint64(0,BigInt.asUintN(64,BigInt(/^\d+$/.test(e)?e:0)),!0),A(V,this,_writeBoth).call(this)}writeData(e,t=1/0){let n=ca(e),r=Math.min(t,n.length);if(A(V,this,_reserve).call(this,r*8),this.bits&7)for(let e=0;e<r;e+=1)this.writeUInt(n[e],8);else j(B,this).set(n.subarray(0,r),this.bits>>3),this.bits+=r*8}writeString(e){let t=ca(e),n=t.indexOf(0);this.writeData(n<0?t:t.subarray(0,n)),this.writeUInt(0,8)}};function _writeBoth(){let e=z.getUint32(4,!0);this.writeUInt(z.getUint32(0,!0),32),this.writeUInt(e,32)}function _reserve(e){let t=Math.ceil((this.bits+e)/8);if(t<=j(B,this).length)return;let n=new Uint8Array(Math.max(t,j(B,this).length*2));n.set(j(B,this)),k(B,this,n)}var H=new WeakSet,NetReader=class{constructor(e,t=e.length*8){T(this,H),C(this,`at`,0),this.source=e,this.bits=t}get bitsLeft(){return Math.max(0,this.bits-this.at)}readUInt(e){if(!(e>=1&&e<=32))throw RangeError(`The number of bits has to be from 1 to 32.`);let t=0;for(let n=0;n<e;){let r=this.at&7,i=Math.min(8-r,e-n);t+=((this.source[this.at>>3]??0)>>r&(1<<i)-1)*2**n,this.at+=i,n+=i}return t}readInt(e){let t=this.readUInt(e);return t>=2**(e-1)?t-2**e:t}readFloat(){return z.setUint32(0,this.readUInt(32),!0),z.getFloat32(0,!0)}readDouble(){return A(H,this,_readBoth).call(this),z.getFloat64(0,!0)}readUInt64(){return A(H,this,_readBoth).call(this),String(z.getBigUint64(0,!0))}readData(e){let t=new Uint8Array(Math.max(0,Math.min(e,Math.ceil(this.bitsLeft/8))));for(let e=0;e<t.length;e+=1)t[e]=this.readUInt(8);return t}readString(){let e=[];for(;this.bitsLeft>=8;){let t=this.readUInt(8);if(t===0)break;e.push(t)}return sn(Uint8Array.from(e))}};function _readBoth(){z.setUint32(0,this.readUInt(32),!0),z.setUint32(4,this.readUInt(32),!0)}var U=Object.freeze({LINES:1,TRIANGLES:2,QUADS:7}),unit=e=>y(e,1/(de(e)||1)),vertex=(e,t,n,r)=>[...e,t,n,...r],W=[[0,0],[1,0],[1,1],[0,1]],createQuad=(e,t)=>e.flatMap((e,n)=>vertex(e,...W[n],t));function createFacingQuad(e,t,n,r,i,a){let[,o,s]=x(ue([t,[0,0,0],[0,0,0]]).map((e,t)=>t<2?e:0)),c=a*Math.PI/180,[l,u]=[Math.cos(c),Math.sin(c)],[d,f]=[o,y(s,-1)],p=w(y(d,l),y(f,u)),m=S(y(f,l),y(d,u));return createQuad(W.map(([t,i])=>w(e,w(y(p,(t-.5)*n),y(m,(i-.5)*r)))),i)}var la=[[1,3,7,5],[2,0,4,6],[3,2,6,7],[0,1,5,4],[6,4,5,7],[0,2,3,1]],ua=[[0,1],[1,3],[3,2],[2,0],[4,5],[5,7],[7,6],[6,4],[0,4],[1,5],[2,6],[3,7]];function getCorners(e,t,n,r){let i=x(t);return Array.from({length:8},(t,a)=>[0,1,2].reduce((e,t)=>w(e,y(i[t],a&1<<t?r[t]:n[t])),e))}function createSphere(e,t,n,r,i,a=!1){let at=(a,o)=>{let[s,c]=[a/n*Math.PI*2,o/r*Math.PI],l=[Math.sin(c)*Math.cos(s),Math.sin(c)*Math.sin(s),Math.cos(c)];return vertex(w(e,y(l,t)),a/n,o/r,i)},o=[];for(let e=0;e<n;e+=1)for(let t=0;t<r;t+=1){let[n,r,i,s]=[at(e,t),at(e,t+1),at(e+1,t+1),at(e+1,t)];o.push(...a?[...n,...r,...n,...s]:[...s,...i,...r,...n])}return o}function createBeam(e,t){let n=[],getSide=n=>{let r=S(e[Math.min(n+1,e.length-1)].pos,e[Math.max(n-1,0)].pos);return y(unit(se(r,t?S(t,e[n].pos):[0,0,-1])),e[n].width/2)};for(let t=0;t+1<e.length;t+=1){let[r,i]=[e[t],e[t+1]],[a,o]=[getSide(t),getSide(t+1)];n.push(...vertex(S(r.pos,a),0,r.u,r.color),...vertex(w(r.pos,a),1,r.u,r.color),...vertex(w(i.pos,o),1,i.u,i.color),...vertex(S(i.pos,o),0,i.u,i.color))}return n}var G=e(e=>[e.get(1),e.get(2),e.get(3)],`triple`),toObject=e=>Object.fromEntries(e.entries()),da=4096,eo=2;async function readDataAddress(e){let[,t,n]=/^data:([^,]*),(.*)$/s.exec(e)??[];if(n===void 0)throw Error(`This is no picture`);return t.endsWith(`;base64`)?N(n.replace(/\s+/g,``)):D(decodeURIComponent(n))}function createRenderApi(e,{renderer:n=new dn,readPicture:r,http:a}){e.renderer=n;let[o,s]=[Object.create(null),Object.create(null)],c=0,keep=(e,t)=>(c+=1,e[c]=t,c),color=(e,t,n,r)=>[e,t,n,r],l=[255,255,255,255],u=[255,255,255,255],d=n.fonts.get(`default`),f=[0,0],p=U.TRIANGLES,m=[],h=[],draw=(e,t,r)=>n.draw(e,t,r),withDepth=(e,t)=>{let{depth:r}=n;r||n.set(`depth`,e===!1?null:{writes:e===!0}),t(),n.set(`depth`,r)};e.onClose(()=>{for(let e of Object.values(s))e&&n.removeTexture(e)});let loadPicture=(t,i,a)=>{let finish=(...t)=>{e.isClosed||e.protect(()=>a.call(...t))},read=async()=>{if(!r)throw Error(`There are no pictures here`);let a=await r(await i());return e.isClosed?[]:(n.removeTexture(s[t]),Object.assign(s[t],{width:a.width,height:a.height,picture:a,paint:null}),[a.width,a.height])};read().then(e=>finish(...e),()=>finish())},loadAddress=async e=>{if(e.startsWith(`data:`))return readDataAddress(e);if(!/^https?:/i.test(e)||!a)throw Error(`There is no such picture`);let t=await a(e,{method:`GET`,headers:{}});return t.body??t};return{create_picture:(e,t,n=eo)=>keep(s,new M(`picture`,e,t,{isTarget:!0,scale:n})),remove_picture(e){n.removeTexture(s[e]),s[e]=null},show_picture(t){e.canvas&&n.show(s[t],e.canvas),n.reset()},create_material:(e,t)=>keep(o,new ln(e,t)),game_material:e=>{let t=cn(e),n=t.get(`$basetexture`);return new i(keep(o,t),n?keep(s,n):void 0,t.shader)},set_material:(e,r,i,a)=>n.setMaterialValue(o[e],r,a?s[i]:i instanceof t?i.entries().map(([,e])=>e):i),create_target:(e,t,n)=>keep(s,new M(e,...[t,n].map(e=>Math.min(Math.max(Math.trunc(e),1),da)),{isTarget:!0})),create_texture:e=>keep(s,new M(e,1,1,{paint:()=>[255,255,255,255]})),white_texture:()=>keep(s,n.white),use_surface_material(e){n.surfaceMaterial=e===void 0?n.flatMaterial:o[e]},use_material(e){n.material=e===void 0?n.colorMaterial:o[e]},screen_size:()=>new i(...n.getScreenSize()),view_size:()=>new i(n.view.width,n.view.height),draw_color:(...e)=>void(l=color(...e)),text_color:(...e)=>void(u=color(...e)),text_place:(e,t)=>void(f=[e,t]),create_font:(e,t)=>n.fonts.create(e,toObject(t)),use_font:e=>void(d=n.fonts.get(e)),text_size:e=>new i(...n.fonts.getSize(d,e)),draw_text(e){f[0]=n.drawLetters(d,e,...f,u)},draw_rect:(e,t,r,i)=>n.drawRect(e,t,r,i,l),draw_picture:(e,t,r,i,...a)=>n.drawRect(e,t,r,i,l,n.surfaceMaterial,a.length?a:void 0),draw_turned:(e,t,r,i,a)=>n.drawRotatedRect(e,t,r,i,a,l,n.surfaceMaterial),draw_line:(e,t,r,i)=>n.drawLine(e,t,r,i,l),draw_ring(e,t,r,i,a,o,s){let c=Math.min(Math.max(Math.ceil(Math.abs(r)*2),12),128),l=color(i,a,o,s),at=n=>[e+r*Math.cos(n/c*Math.PI*2),t+r*Math.sin(n/c*Math.PI*2)];for(let e=0;e<c;e+=1)n.drawLine(...at(e),...at(e+1),l)},draw_poly(e){let t=e.entries().sort(([e],[t])=>e-t).map(([,e])=>e),r=[];for(let e=0;e+3<t.length;e+=4)r.push(t[e],t[e+1],0,t[e+2],t[e+3],...l);draw(6,r,n.surfaceMaterial)},begin_mesh(e){p=e,m=[]},add_vertex:(...e)=>void m.push(...e),end_mesh(){let e=[];for(let t=0;t+11<m.length;t+=12)for(let n=0;n<9;n+=1)e.push(m[t+n]);draw(p,e),m=[]},keep_mesh(){let e=n.createMesh(p,m);return m=[],keep(s,{mesh:e,handle:null})},draw_mesh:e=>n.drawMesh(s[e].mesh),remove_mesh(e){n.removeMesh(s[e].mesh),s[e]=null},next_camera_view:(e,t,r,i)=>n.useViewForCamera(e,t,r,i),start_plane:e=>n.startPlane(e&&toObject(e)),start_camera:(e,t,r)=>{let{part:i,ortho:a,...o}=toObject(r);n.startCamera({origin:G(e),angles:G(t),...o,part:i&&toObject(i),ortho:a&&toObject(a)})},end_camera:()=>n.endCamera(),push_model:(e,...t)=>n.pushModel(t,e),pop_model:()=>n.popModel(),get_model:()=>new i(...n.model),to_screen:(e,t,r)=>{let a=n.toView([e,t,r]);return new i(a.x,a.y,a.isVisible)},push_target:(e,...t)=>n.pushTarget(e===void 0?null:s[e],t.length===4?{x:t[0],y:t[1],width:t[2],height:t[3]}:null),pop_target:()=>n.popTarget(),set_target:e=>n.setTarget(e===void 0?null:s[e]),set_view:(e,t,r,i)=>n.setView(e,t,r,i),clear:(e,t,r,i,a,o)=>n.clear([e,t,r,i],!!a,o?0:null),clear_depth:e=>n.clear(null,!0,e?0:null),clear_stencil:()=>n.clear(null,!1,0),clear_obeying:(e,t,r,i,a)=>n.clear([e,t,r,i],!!a,null,{obeysStencil:n.stencil.isOn}),clear_stencil_rect(e,t,r,i,a){let{view:o}=n;n.pushTarget(n.target,{x:o.x+e,y:o.y+t,width:r-e,height:i-t}),n.clear(null,!1,a),n.popTarget()},set_stencil:(e,t)=>n.setStencil({[e]:t}),set_scissor:(e,t,r,i,a)=>n.set(`scissor`,a?{x:e,y:t,width:r-e,height:i-t}:null),override_blend:(e,...t)=>n.set(`blending`,e?t.filter(e=>e!==void 0):null),override_depth:(e,t)=>n.set(`depth`,e?{writes:!!t}:null),cull_clockwise:e=>n.set(`cullsClockwise`,e),set_tint:(...e)=>n.set(`tint`,e),set_light:(e,t)=>n.set(`light`,{isOn:e,box:t?t.entries().map(([,e])=>G(e)):n.light.box}),push_filter:(e,t)=>n.pushFilter(e,t),pop_filter:e=>n.popFilter(e),capture_pixels:()=>n.capturePixels(),read_pixel:(e,t)=>new i(...n.readPixel(e,t)),capture:(e,t,r,i,a,o)=>n.capture({x:e,y:t,width:r,height:i,type:a,quality:o})??void 0,blur:(e,t,r,i)=>n.blur(s[e],t,r,i),draw_quad(e,t,n,r,i,a,o,s,c,l,u,d,f,p,m,h){draw(U.QUADS,createQuad([[e,t,n],[r,i,a],[o,s,c],[l,u,d]],color(f,p,m,h)))},draw_facing_quad:(e,t,n,r,i,a,o,s,c)=>draw(U.QUADS,createFacingQuad(G(e),G(t),n,r,color(i,a,o,s),c)),draw_box:(e,t,n,r,i,a,o,s)=>draw(U.QUADS,function createBox(e,t,n,r,i){let a=getCorners(e,t,n,r);return la.flatMap(e=>createQuad([e[3],e[2],e[1],e[0]].map(e=>a[e]),i))}(...[e,t,n,r].map(G),color(i,a,o,s))),draw_box_lines:(e,t,r,i,a,o,s,c,l)=>withDepth(l,()=>draw(U.LINES,function createBoxLines(e,t,n,r,i){let a=getCorners(e,t,n,r);return ua.flat().flatMap(e=>vertex(a[e],0,0,i))}(...[e,t,r,i].map(G),color(a,o,s,c)),n.colorMaterial)),draw_line_3d:(e,t,r,i,a,o,s)=>withDepth(s,()=>draw(U.LINES,[...G(e),0,0,r,i,a,o,...G(t),0,0,r,i,a,o],n.colorMaterial)),draw_sphere:(e,t,n,r,i,a,o,s)=>draw(U.QUADS,createSphere(G(e),t,Math.floor(n),Math.floor(r),color(i,a,o,s))),draw_sphere_lines:(e,t,r,i,a,o,s,c,l)=>withDepth(l,()=>draw(U.LINES,createSphere(G(e),t,Math.floor(r),Math.floor(i),color(a,o,s,c),!0),n.colorMaterial)),draw_sprite:(e,t,r,i,a,o,s)=>draw(U.QUADS,function createSprite(e,t,n,r,i){let[,a,o]=i?x(i.angles):[null,[-1,0,0],[0,-1,0]];return createQuad(W.map(([r,i])=>w(e,w(y(a,(.5-r)*t),y(o,(.5-i)*n)))),r)}(G(e),t,r,color(i,a,o,s),n.cameraPlace)),start_beam:()=>void(h=[]),add_beam:(e,t,n,r,i,a,o)=>void h.push({pos:G(e),width:t,u:n,color:color(r,i,a,o)}),end_beam(){draw(U.QUADS,createBeam(h,n.cameraPlace?.origin??null)),h=[]},load_picture:(e,t,n)=>loadPicture(e,async()=>typeof t==`string`?D(t):t,n),load_address:(e,t,n)=>loadPicture(e,()=>loadAddress(t),n),place_picture(e,t,r,i,a,o,c){let l=new ln(`picture`,`UnlitGeneric`);l.set(`$basetexture`,s[t]),n.pushTarget(s[e]),n.startPlane(),n.clear([0,0,0,0]);for(let e of[`mag`,`min`])n.pushFilter(e,c?2:1);n.drawRect(r,i,a,o,[255,255,255,255],l);for(let e of[`mag`,`min`])n.popFilter(e);n.endCamera(),n.popTarget()}}}var to=536870912,no=76561197960265728n,toBytes=e=>typeof e==`string`?D(e):e,triple=e=>[e.get(1),e.get(2),e.get(3)],later=(e,t)=>(...n)=>e.protect(()=>t.call(...n));function createTimeApi(e){let{clock:t}=e.world,n=new Map,r=new Set,i=new Set,known=(e,t)=>{let r=n.get(String(e));return r?t(r,String(e))??!0:!1},toReps=e=>e>0?Math.floor(e):1/0,toMs=e=>Math.max(0,Number(e)||0)*1e3,removeTimer=e=>void known(e,(e,t)=>{e.remove(),n.delete(t),i.delete(t)}),pause=e=>known(e,e=>{if(e.isPaused)return!1;e.pause()}),unpause=e=>known(e,(e,t)=>{if(!e.isPaused||i.has(t))return!1;e.resume()});return e.onClose(()=>{for(let e of[...n.values(),...r])e.remove()}),{cur_time:()=>t.nowSec(),sys_time:()=>performance.now()/1e3,frame_time:()=>t.tickIntervalMs/1e3,tick_interval:()=>t.tickIntervalMs/1e3,tick_count:()=>e.ticks,create_timer:function createTimer(i,a,o,s){let c=later(e,s);if(i===void 0){let e=t.createTimer(toMs(a),()=>{r.delete(e),c()});r.add(e);return}removeTimer(i);let l=t.createTimer(toMs(a),()=>{c(),l.repsLeft<=0&&n.get(i)===l&&n.delete(i)},toReps(o));n.set(i,l)},has_timer:e=>n.has(String(e)),remove_timer:removeTimer,adjust_timer:(t,n,r,i)=>known(t,t=>{r!==void 0&&(t.repsLeft=toReps(r)),i&&(t.callback=later(e,i));let{isPaused:a}=t;t.restart(toMs(n)),a&&t.pause()}),start_timer:e=>known(e,(e,t)=>{i.delete(t),e.restart()}),stop_timer:e=>known(e,(e,t)=>{if(i.has(t))return!1;e.restart(),e.pause(),i.add(t)}),pause_timer:pause,unpause_timer:unpause,toggle_timer:e=>known(e,t=>t.isPaused?unpause(e):pause(e)),timer_left:e=>{let t=n.get(String(e));return t&&t.timeLeftMs/1e3*(t.isPaused?-1:1)},timer_reps:e=>{let t=n.get(String(e))?.repsLeft;return t===1/0?-1:t},os_time(e){if(!e)return Math.floor(Date.now()/1e3);let[t,n,r,i=12,a=0,o=0]=[`year`,`month`,`day`,`hour`,`min`,`sec`].map(t=>e.get(t));return Math.floor(new Date(t,n-1,r,i,a,o).getTime()/1e3)},os_date:formatDate}}var two=e=>String(e).padStart(2,`0`);function formatDate(e=`%c`,t=Date.now()/1e3){let n=e.startsWith(`!`),r=n?e.slice(1):e,i=new Date(t*1e3);n&&(i=new Date(i.getTime()+i.getTimezoneOffset()*6e4));let[a,o,s,c,l,u]=[i.getFullYear(),i.getMonth()+1,i.getDate(),i.getHours(),i.getMinutes(),i.getSeconds()],d=Math.round((Date.UTC(a,o-1,s)-Date.UTC(a,0,1))/864e5)+1;if(r.startsWith(`*t`))return{year:a,month:o,day:s,hour:c,min:l,sec:u,yday:d,wday:i.getDay()+1,isdst:!1};let name=e=>i.toLocaleString(`en-US`,e),f={a:()=>name({weekday:`short`}),A:()=>name({weekday:`long`}),b:()=>name({month:`short`}),B:()=>name({month:`long`}),c:()=>formatDate(`%m/%d/%y %H:%M:%S`,i.getTime()/1e3),d:()=>two(s),H:()=>two(c),I:()=>two(c%12||12),j:()=>String(d).padStart(3,`0`),m:()=>two(o),M:()=>two(l),p:()=>c<12?`AM`:`PM`,S:()=>two(u),w:()=>i.getDay(),x:()=>formatDate(`%m/%d/%y`,i.getTime()/1e3),X:()=>formatDate(`%H:%M:%S`,i.getTime()/1e3),y:()=>two(a%100),Y:()=>a,"%":()=>`%`};return r.replace(/%(.)/gs,(e,t)=>f[t]?.()??e)}function createConsoleApi(e){let{convars:t}=e.world,n=new Set;e.onClose(()=>n.forEach(e=>t.removeCommand(e))),e.onClose(t.onChange((t,n,r)=>{let toText=e=>String(typeof e==`boolean`?Number(e):e);e.callHost(`convar_changed`,t,toText(r),toText(n))}));let execute=n=>e.protect(()=>e.write(`${t.executeCommand(n,{isByScript:!0})}
`));return{write:t=>e.write(t),report:t=>e.reportError(t),has_convar:e=>t.has(e),get_convar(e){let{defaultValue:n,description:r,min:a,max:o}=t.getEntry(e),toText=e=>String(typeof e==`boolean`?Number(e):e);return new i(t.getString(e),toText(n),r,a,o)},set_convar:(e,n)=>void t.set(e,n),create_convar(e,n,r,i,a){if(t.has(e))return;let o=n.trim()!==``&&Number.isFinite(Number(n));t.define(e,o?Number(n):n,{type:o?`number`:`string`,description:r,min:i,max:a})},add_command(r){n.has(r)||t.commands.has(r)||(t.registerCommand(r,t=>e.capture(()=>e.callHost(`run_command`,r,t))),n.add(r))},remove_command(e){n.delete(e)&&t.removeCommand(e)},run_console:(e,t)=>execute([e,...t.entries().map(([,e])=>`"${String(e).replace(/["\\]/g,`\\$&`)}"`)].join(` `)),console_line:e=>execute(e),server_info:t=>Object.hasOwn(e.world.serverInfo,t)?e.world.serverInfo[t]:void 0}}function createNetApi(e){let t=null,n=[],write=()=>{if(!t)throw Error(`There is no message, net.Start() begins one.`);return t},read=()=>e.reader??new NetReader(new Uint8Array);return{net_start(e){t=new NetWriter(e)},net_hold(){n.push(t),t=null},net_release(){t=n.pop()??null},net_abort(){t=null},net_written:()=>t?new i(Math.ceil(t.bits/8),t.bits):void 0,net_left:()=>e.reader?new i(Math.ceil(read().bitsLeft/8),read().bitsLeft):void 0,net_send(n){let{name:r,bytes:i,bits:a}=write();t=null,e.send({name:r,bytes:i,bits:a,players:n?.entries().map(([,t])=>e.world.players.getById(t)).filter(Boolean)??null})},write_uint:(e,t)=>write().writeUInt(e,t),write_int:(e,t)=>write().writeUInt(e,t),write_float:e=>write().writeFloat(e),write_double:e=>write().writeDouble(e),write_uint64:e=>write().writeUInt64(e),write_string:e=>write().writeString(e),write_data:(e,t)=>write().writeData(e,t),read_uint:e=>read().readUInt(e),read_int:e=>read().readInt(e),read_float:()=>read().readFloat(),read_double:()=>read().readDouble(),read_uint64:()=>read().readUInt64(),read_string:()=>read().readString(),read_data:e=>read().readData(e)}}var hash=e=>t=>String(e(toBytes(String(t)))),ro={crc32:hash(c),md5:hash(s),sha1:hash(l),sha256:hash(m),compress:e=>e?tr(toBytes(e)):void 0,decompress(e,t=to){try{return er(toBytes(e),t)}catch{}},encode_base64:e=>un(toBytes(e)),decode_base64(e){try{return N(e.replace(/\s+/g,``))}catch{}},parse_json(e){try{return JSON.parse(e)}catch{}},steam_id_from_64(e){if(!/^\d{1,20}$/.test(e))return`STEAM_0:0:0`;let t=BigInt(e)-no;return t>0n?`STEAM_0:${t&1n}:${t>>1n}`:`STEAM_0:0:0`},steam_id_to_64(e){let[,t,n]=/^STEAM_\d:([01]):(\d{1,10})$/.exec(e)??[];return n===void 0?`0`:String(no+BigInt(n)*2n+BigInt(t))},is_in_world:(...e)=>re(e),ray_box(e,t,n,r,a,o){let[s,c,l,u,d,f]=[e,t,n,r,a,o].map(triple),m=x(u),h={type:`box`,min:d,max:f},g=b(l,m,s),_=b([0,0,0],m,c),v=p(h,g,_);if(v===null)return;let te=ce([0,0,0],m,ee(h,w(g,y(_,v))));return new i(...w(s,y(c,v)),...te,v)}};function createHttpApi(e,t){let n=new Set;e.onClose(()=>n.forEach(e=>e.abort()));let toObject=e=>Object.fromEntries(e.entries().map(([e,t])=>[String(e),String(t)]));return{http_request(r,i,a,o,s,c,l,u,d){let f=toObject(a),p=new URLSearchParams(toObject(o)).toString(),m=[`GET`,`HEAD`].includes(i),h=new AbortController;n.add(h);let finish=(t,...r)=>{n.delete(h),e.isClosed||later(e,t)(...r)},g=setTimeout(()=>h.abort(Error(`The site did not answer in time`)),l*1e3),send=async()=>{if(!t)throw Error(`HTTP is off`);return t(m&&p?`${r}${r.includes(`?`)?`&`:`?`}${p}`:r,{signal:h.signal,method:i,headers:!m&&(c||!s)?{"Content-Type":c??`application/x-www-form-urlencoded`,...f}:f,body:m?void 0:s===void 0?p:toBytes(s)})};send().finally(()=>clearTimeout(g)).then(e=>finish(u,e.status??200,e.body??e,e.headers??{}),e=>finish(d,h.signal.aborted?`timeout`:e.message))}}}function createSoundApi(e,t){let{clock:n,entities:r}=e.world,i=new Map,a=0,stop=e=>{e.timer?.remove(),e.timer=null,e.playing&&(e.playing=!1,t?.stop?.(e))};e.onClose(()=>i.forEach(stop));let o=new Map([[`volume`,`setVolume`],[`pitch`,`setPitch`],[`level`,``],[`dsp`,``]]);return{create_sound(e,t){return a+=1,i.set(a,{key:a,entity:r.getById(e),path:t,volume:1,pitch:100,dsp:0,level:75,playing:!1,fading:!1,timer:null}),a},play_sound(e,n,r){let a=i.get(e);stop(a),Object.assign(a,{volume:n,pitch:r,playing:!0,fading:!1}),t?.play?.(a,{duration:0,fade:0,allowLoop:!0})},stop_sound(e,r){let a=i.get(e);if(!(r>0)||!a.playing)return stop(a);a.fading=!0,t?.fadeOut?.(a,r),a.timer?.remove(),a.timer=n.createTimer(r*1e3,()=>stop(a))},set_sound(e,n,r,a=0){let s=i.get(e);o.has(n)&&(s[n]=r,o.get(n)&&t?.[o.get(n)]?.(s,r,a))},get_sound:(e,t)=>t===`playing`||o.has(t)?i.get(e)[t]:void 0,emit_sound:(e,n,i,a,o)=>t?.emit?.(r.getById(e),n,{level:i,pitch:a,volume:o,loop:!1,allowLoop:!1}),stop_emitted:(e,n)=>t?.stopEmitted?.(r.getById(e),n)}}var createSystemApi=(e,{http:t,sound:n})=>({...createTimeApi(e),...createConsoleApi(e),...createNetApi(e),...ro,...createHttpApi(e,t),...createSoundApi(e,n)}),K={values:oa,standard:ia,systems:aa,files:ra,entities:na,wire:sa},io={drawing:ta,client:ea},q=new WeakMap,J=new WeakMap,Y=new WeakMap,X=new WeakMap,Z=new WeakMap,Q=new WeakMap,$=new WeakSet,Realm=class{constructor(e,t){T(this,$),O(this,q,void 0),O(this,J,new Map),O(this,Y,[]),O(this,X,``),O(this,Z,null),O(this,Q,void 0),C(this,`ticks`,0),C(this,`reader`,null),C(this,`isClosed`,!1),C(this,`renderer`,null),C(this,`canvas`,null),C(this,`cursor`,[0,0]),this.lua=e,this.world=t.world,this.scripts=t.scripts??new Map,this.files=t.files??new oe,k(Q,this,t);for(let[t,n]of Object.entries(dr))e.globals.set(t,n);let r=t.isServer??!0;this.isServer=r,[n(k,[q,this])._]=e.run(`return ...`,`=host`,{is_server:r,is_client:!r,...createSystemApi(this,t),...createFileApi(this),...createEntityApi(this),...o(this),...r?{}:{...createRenderApi(this,t),...createClientApi(this)}});for(let[t,n]of Object.entries(r?K:{...K,...io}))e.run(n,`=[game ${t}]`,j(q,this));A($,this,_listen).call(this,r)}run(e,t,...n){return this.lua.run(e,t,...n)}runHook(e,...t){return this.callHost(`run_hook`,e,...t)}getEntity(e){return j(q,this).get(`to_entity`).call(e?.entIndex)[0]}loadClass(e){j(q,this).get(`load_class`).call(e)}startEntity(e,t){return j(q,this).get(`start_entity`).call(e.entIndex,t)[0]}receive({name:e,bytes:t,bits:n},r=null){let i=this.reader;this.reader=new NetReader(t,n);try{return this.protect(()=>j(q,this).get(`receive`).call(e,n,r?this.getEntity(r):void 0))?.[0]??!0}finally{this.reader=i}}read({bytes:e,bits:t},n){let r=this.reader;this.reader=new NetReader(e,t);try{return this.protect(()=>n.call())??[]}finally{this.reader=r}}usePorts(){j(q,this).get(`use_ports`).call()}get valueFunctions(){return[`pack_value`,`unpack_value`,`to_entity`].map(e=>j(q,this).get(e))}get readString(){return this.lua.globals.get(`net`).get(`ReadString`)}hostFunction(e){return j(q,this).get(e)}close(){if(!this.isClosed){this.isClosed=!0;for(let e of j(Y,this))e();this.lua.close()}}callHost(e,...t){let n=j(J,this).get(e);return n||(n=j(q,this).get(e),j(J,this).set(e,n)),this.protect(()=>n.call(...t))??[]}protect(e){try{return e()}catch(e){if(e instanceof WebAssembly.Exception)throw e;this.reportError(e instanceof r?[e.message,e.traceback].filter(Boolean).join(`
`):e.message)}}reportError(e){(j(Q,this).onError??console.error)(e)}write(e){if(j(Z,this)){j(Z,this).push(e);return}let t=(j(X,this)+e).split(`
`);k(X,this,t.pop());for(let e of t)(j(Q,this).onPrint??console.log)(e)}capture(e){let t=j(Z,this),n=[];k(Z,this,n);try{e()}finally{k(Z,this,t)}return n.join(``).trimEnd()}send(e){j(Q,this).onMessage?.(e)}onClose(e){j(Y,this).push(e)}};function _listen(e){let{clock:t,entities:n,players:r,chat:i}=this.world,hook=e=>(...t)=>this.runHook(e,...t.map(e=>typeof e==`object`?this.getEntity(e):e)),listen=(e,t)=>{e.add(t),this.onClose(()=>e.delete(t))};listen(n.onCreate,e=>this.callHost(`entity_created`,e.entIndex)),listen(n.onRemove,e=>this.callHost(`entity_removed`,e.entIndex)),this.onClose(t.onThink(()=>{this.ticks+=1,this.callHost(`think`),this.runHook(`Think`)})),this.onClose(t.onTick(()=>this.runHook(`Tick`))),(e||!this.world.serverInfo.singleplayer)&&this.onClose(r.on(`key`,(e,t,n,r)=>{let i=I.get(t),a=ei.get(r);a!==void 0&&hook(n?`KeyPress`:`KeyRelease`)(e,a),i!==void 0&&hook(n?`PlayerButtonDown`:`PlayerButtonUp`)(e,i)})),e&&(listen(this.world.constraints.onRemove,({id:e})=>this.callHost(`constraint_removed`,e)),this.onClose(r.on(`connected`,hook(`PlayerInitialSpawn`))),this.onClose(r.on(`disconnected`,hook(`PlayerDisconnected`))),this.onClose(r.on(`spawn`,hook(`PlayerSpawn`))),this.onClose(r.on(`death`,hook(`PlayerDeath`))),this.onClose(r.on(`changedTeam`,hook(`PlayerChangedTeam`))),this.onClose(r.on(`enteredVehicle`,(e,t)=>hook(`PlayerEnteredVehicle`)(e,t,0))),this.onClose(r.on(`leftVehicle`,hook(`PlayerLeaveVehicle`))),this.onClose(r.on(`use`,(e,t)=>this.callHost(`entity_used`,e.entIndex,t.entIndex))),this.onClose(i.onSay((e,t,n)=>{let[r]=hook(`PlayerSay`)(e,t,n),i={userid:e.userId,text:r??t,teamonly:+!!n};return this.runHook(`player_say`,i),typeof r==`string`?r:void 0})))}async function createRealm(e){let t=await a({loadLua:e.loadLua,memoryLimit:e.memoryLimit});try{return new Realm(t,e)}catch(e){throw t.close(),e}}export{Realm,createRealm};