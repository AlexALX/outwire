import"./rolldown-runtime-Bl3UH0_7.js";import{t as e}from"./lua_addon-zWbTURXk.js";import{n as t,t as n}from"./classPrivateMethodInitSpec-DKN3QWW-.js";import{i as r,n as i,r as a,t as o}from"./classPrivateFieldGet2-BvKIeEfJ.js";import{n as s}from"./lua_files-B1Loyl3B.js";import{i as c,n as l,o as u,t as d}from"./renderer-DL8BqlcX.js";import{i as f,n as p}from"./byte_text-y9CXVzI7.js";import{t as m}from"./data_files-BBX4jKLG.js";var h=`StarfallEx`,g=[`starfall_processor`,`starfall_screen`,`starfall_hud`,`starfall_hologram`],_=String.raw`
include("autorun/netstream.lua")
SF = {}
SF.Version = ...
if SERVER then SetGlobal2String("SF.Version", SF.Version) end
include("starfall/sflib.lua")
if SERVER then
	-- Its entity "starfall_prop" is made of meshes, which this world does not have
	function SF.createCustomProp() error("custom props are not supported here", 0) end
	-- Constraints are no entities here, so the hook "EntityRemoved" does not hear of them. They tell it themselves
	local call_on_remove, remove_call = SF.CallOnRemove, SF.RemoveCallOnRemove
	function SF.CallOnRemove(ent, key, fn, ...)
		if isentity(ent) then return call_on_remove(ent, key, fn, ...) end
		ent:CallOnRemove(key, fn)
	end
	function SF.RemoveCallOnRemove(ent, key)
		if isentity(ent) then return remove_call(ent, key) end
		ent:RemoveCallOnRemove(key)
	end
end
`;function startStarfall(e,t=h){if(!e.scripts.has(`starfall/sflib.lua`))throw Error(`The files of StarfallEx are missing`);e.run(_,`=starfall`,t),e.runHook(`Initialize`),e.runHook(`InitPostEntity`);for(let t of g)e.scripts.has(`entities/${t}/shared.lua`)&&e.loadClass(t)}var v=String.raw`
local report = ...
hook.Add("StarfallError", "outwire", function(chip, _, _, _, message, traceback) report(chip:EntIndex(), message, traceback or "") end)
local function compile(chip, owner, files, mainfile)
	local copy = {}
	for path, code in pairs(files) do copy[path] = code end
	chip:Compile({ owner = owner, files = copy, mainfile = mainfile })
	return chip.instance ~= nil, chip.name, chip.author
end
-- What is wrong with the directives or the syntax of codes, nil: nothing
local function check(files, data)
	local copy = {}
	for path, code in pairs(files) do copy[path] = code end
	local is_fine, err = pcall(SF.Preprocessor, copy)
	if not is_fine then return (string.gsub(tostring(err), "^.-:%d+: ", "")) end
	for path, code in pairs(copy) do
		local result = not data[path] and SF.CompileString(code, "SF:" .. path, false)
		if isstring(result) then return result end
	end
end
-- A chip out of a dupe, as its ENT:PostEntityPaste() leaves it: the codes are not packed here. They run when the dupe is complete
local function load(chip, owner, files, mainfile, userdata)
	local copy = {}
	for path, code in pairs(files) do copy[path] = code end
	chip.sfdata = { owner = owner, files = copy, mainfile = mainfile, proc = chip }
	chip.starfalluserdata = userdata
end
local function describe(chip) return chip.instance ~= nil, chip.name, chip.author end
local function get_userdata(chip) return chip.starfalluserdata end
-- As the tool of the game does it
local function link(component, chip)
	SF.LinkEnt(component, chip)
	if not chip and component.LinkVehicle then component:LinkVehicle(nil) end
end
local function read_link()
	local component = Entity(net.ReadUInt(16))
	return component:EntIndex(), IsValid(component.link) and component.link:EntIndex() or nil
end
return { compile = compile, check = check, load = load, describe = describe, get_userdata = get_userdata, link = link, read_link = read_link }
`,y=String.raw`
return function(chip)
	if chip.instance then
		local us, percent = chip.instance.perf:getCpuReadableMetrics()
		return us, percent, false
	end
	if chip.error then return chip.clErrorCPUus or 0, chip.clErrorCPUpercent or 0, true end
end
`,b=new WeakMap,x=new WeakSet,Starfall=class extends e{constructor(...e){super(...e),n(this,x),r(this,b,null)}boot(e){startStarfall(e)}onStart(){i(b,this,[this.realm,this.client].map(e=>{let[t]=e.run(y,`=cpu`);return n=>e.protect(()=>t.call(e.getEntity(n)))??[]}))}getFunctions(e){let[t]=e.run(v,`=chips`,(e,t,n)=>this.getEvents(e)?.onError?.({message:t,traceback:n}));return Object.fromEntries(t.entries())}onServerMessage(e){if(e.name!==`starfall_processor_link`)return;let[t,n]=this.realm.read(e,()=>this.call(`read_link`));this.getEvents(t)?.onLink?.(this.world.entities.getById(n)??null)}compile(e,t,n,r){let[i=!1,a,o]=this.call(`compile`,e,t,n,r);return{isRunning:i,name:a,author:o}}load(e,t,n,r,i){this.call(`load`,e,t,n,r,i)}pasteEntity(e,t,n){this.realm.callHost(`paste_entity`,e.entIndex,t,n.map(({entIndex:e})=>e))}describe(e){let[t=!1,n,r]=this.call(`describe`,e);return{isRunning:t,name:n,author:r}}getUserdata(e){return this.call(`get_userdata`,e)[0]??void 0}getCpu(e){return o(b,this).map(t=>{let[n,r,i]=t(e);return n==null?null:{us:n,percent:r,isErrored:i}})}link(e,t){this.call(`link`,e,t)}check(e,t=[]){return this.callUnsafe(`check`,e,Object.fromEntries([...t].map(e=>[e,!0])))[0]??``}startFrame(e){this.client.callHost(`start_frame`,e),this.client.renderer.flush()}drawScreen(e,t){a(x,this,_draw).call(this,t,`draw_screen`,e.entIndex)}hasHud(e){return this.client.callHost(`has_hud`,e.entIndex)[0]??!1}drawHud(e){a(x,this,_draw).call(this,e,`draw_hud`)}pointAt(e,t,n){this.client?.callHost(`point_at`,e?.entIndex,t,n)}};function _draw(e,t,...n){this.client.canvas=e,this.client.callHost(t,...n),this.client.canvas=null}t(Starfall,`noWebAssembly`,`The Starfall compiler cannot run in this browser: it has no support of WebAssembly with exceptions. The code can be edited, but chips do not run`);var S=`#version 300 es
in vec4 a_place;
in vec2 a_uv;
in vec4 a_color;
in vec3 a_normal;
uniform mat4 u_matrix;
uniform mat3 u_normals;
uniform mat3 u_uv;
uniform vec4 u_color;
uniform bvec2 u_usesColor;
uniform bool u_isLit;
uniform vec3 u_light[6];
out vec2 v_uv;
out vec4 v_color;
void main() {
  gl_Position = u_matrix * a_place;
  v_uv = (u_uv * vec3(a_uv, 1.0)).xy;
  vec4 color = vec4(u_usesColor.x ? a_color.rgb : vec3(1.0), u_usesColor.y ? a_color.a : 1.0) * u_color;
  if (u_isLit) {
    vec3 n = u_normals * a_normal;
    n = length(n) > 0.0 ? normalize(n) : vec3(0.0, 0.0, 1.0);
    vec3 share = n * n;
    color.rgb *= share.x * u_light[n.x > 0.0 ? 0 : 1] + share.y * u_light[n.y > 0.0 ? 2 : 3] + share.z * u_light[n.z > 0.0 ? 4 : 5];
  }
  v_color = color;
}`,C=`#version 300 es
precision highp float;
precision highp int;
in vec2 v_uv;
in vec4 v_color;
uniform sampler2D u_texture;
uniform sampler2D u_second;
uniform int u_effect;
uniform float u_values[10];
uniform float u_alphaTest;
out vec4 o_color;
float grey(vec3 color) { return dot(color, vec3(0.299, 0.587, 0.114)); }
void main() {
  if (u_effect == 1) { o_color = v_color; return; }
  vec4 pixel = texture(u_texture, v_uv);
  if (u_effect == 2) {
    vec3 color = pixel.rgb * u_values[5] + u_values[3];
    color = mix(vec3(grey(color)), color, u_values[4]);
    color = mix(color, 1.0 - color, u_values[6]);
    pixel.rgb = color + vec3(u_values[0], u_values[1], u_values[2]) + color * vec3(u_values[7], u_values[8], u_values[9]);
  } else if (u_effect == 3) {
    pixel.rgb = mix(vec3(grey(pixel.rgb)), pixel.rgb, u_values[3]) * vec3(u_values[0], u_values[1], u_values[2]);
  } else if (u_effect == 4) {
    pixel.rgb = max(pixel.rgb - u_values[0], 0.0) * u_values[1];
  } else if (u_effect == 5) {
    vec2 size = vec2(textureSize(u_second, 0));
    float count = max(floor(size.x / size.y), 1.0);
    float step = min(floor(grey(pixel.rgb) * count), count - 1.0);
    pixel.rgb = texture(u_second, vec2((step + fract(v_uv.x * u_values[0])) / count, fract(v_uv.y * u_values[1]))).rgb;
  } else if (u_effect == 6) {
    vec4 sum = vec4(0.0);
    vec2 step = vec2(u_values[0], u_values[1]) / vec2(textureSize(u_texture, 0));
    float weights = 0.0;
    for (int i = -4; i <= 4; i++) {
      float weight = exp(-float(i * i) / 8.0);
      sum += texture(u_texture, v_uv + step * float(i) / 4.0) * weight;
      weights += weight;
    }
    pixel = sum / weights;
  } else if (u_effect == 7) {
    pixel.a = 1.0;
  }
  pixel *= v_color;
  if (pixel.a < u_alphaTest) discard;
  o_color = pixel;
}`,w={"":0,fill:1,colour:2,bloom:3,downsample:4,texturize:5,blur:6,opaque:7},T={a_place:4,a_uv:2,a_color:4,a_normal:3},E=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],D=[1,0,0,0,1,0,0,0,1],O=[0,1].map(e=>new Float32Array([[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]].flatMap(([t,n])=>[t,n,0,1,(t+1)/2,e?(1-n)/2:(n+1)/2,1,1,1,1]))),transpose4=e=>[0,1,2,3].flatMap(t=>[0,4,8,12].map(n=>e[n+t]));function createWebGlDevice({createCanvas:e,onRestore=()=>{}}){let t=e(512,512),n=t.getContext(`webgl2`,{alpha:!0,antialias:!1,depth:!1,stencil:!1,premultipliedAlpha:!0,preserveDrawingBuffer:!1});if(!n)return null;let r=new WebGlDevice(n,t,e);return t.addEventListener(`webglcontextlost`,e=>e.preventDefault()),t.addEventListener(`webglcontextrestored`,()=>{r.start(),onRestore()}),r}var k=new WeakMap,A=new WeakMap,j=new WeakMap,M=new WeakMap,N=new WeakMap,P=new WeakMap,F=new WeakMap,I=new WeakMap,L=new WeakMap,R=new WeakSet,WebGlDevice=class{constructor(e,t,a){n(this,R),r(this,k,void 0),r(this,A,void 0),r(this,j,void 0),r(this,M,void 0),r(this,N,0),r(this,P,void 0),r(this,F,void 0),r(this,I,new c(`blank`,1,1)),r(this,L,null),i(k,this,e),i(A,this,t),i(j,this,a),this.start()}start(){let e=o(k,this);i(N,this,o(N,this)+1),i(L,this,null);let t=e.createProgram();for(let[n,r]of[[e.VERTEX_SHADER,S],[e.FRAGMENT_SHADER,C]]){let i=e.createShader(n);if(e.shaderSource(i,r),e.compileShader(i),!e.getShaderParameter(i,e.COMPILE_STATUS)&&!e.isContextLost())throw Error(e.getShaderInfoLog(i));e.attachShader(t,i)}if(Object.keys(T).forEach((n,r)=>e.bindAttribLocation(t,r,n)),e.linkProgram(t),!e.getProgramParameter(t,e.LINK_STATUS)&&!e.isContextLost())throw Error(e.getProgramInfoLog(t));e.useProgram(t),i(M,this,Object.fromEntries(`matrix normals uv color usesColor isLit light texture second effect values alphaTest`.split(` `).map(n=>[n,e.getUniformLocation(t,`u_${n}`)]))),e.uniform1i(o(M,this).texture,0),e.uniform1i(o(M,this).second,1),e.pixelStorei(e.UNPACK_ALIGNMENT,1),e.frontFace(e.CCW),e.depthFunc(e.LEQUAL),e.clearDepth(1),i(P,this,a(R,this,_createArray).call(this,10)),i(F,this,new Map)}remove(e){let t=o(k,this),{handle:n}=e;e.handle=null,n?.generation===o(N,this)&&(t.deleteTexture(n.texture),n.frame&&t.deleteFramebuffer(n.frame),n.depth&&t.deleteRenderbuffer(n.depth))}writePicture(e,t,n,r){let i=o(k,this),s=a(R,this,_getHandle).call(this,e);i.activeTexture(i.TEXTURE0),i.bindTexture(i.TEXTURE_2D,s.texture),i.texSubImage2D(i.TEXTURE_2D,0,t,n,i.RGBA,i.UNSIGNED_BYTE,r)}draw(e,t){let n=o(k,this);a(R,this,_prepare).call(this,e,{matrix:E,normals:D,uv:D,color:[1,1,1,1],usesColor:[1,1],light:null}),a(R,this,_drawStream).call(this,t,e.isLines?n.LINES:n.TRIANGLES)}createMesh(e,t){let n=o(k,this),r={...a(R,this,_createArray).call(this,13),isLines:t,count:e.length/13,generation:o(N,this)};return n.bufferData(n.ARRAY_BUFFER,e,n.STATIC_DRAW),r}drawMesh(e,t,{matrix:n,model:r,tint:i,light:s}){if(t.generation!==o(N,this))return;let c=o(k,this),{transform:l}=e;a(R,this,_prepare).call(this,e,{matrix:transpose4(n),normals:[0,1,2].flatMap(e=>[0,4,8].map(t=>r[t+e])),uv:l?[l[0],l[4],0,l[1],l[5],0,l[3],l[7],1]:D,color:e.color.map((e,t)=>e*i[t]),usesColor:[e.hasVertexColor,e.hasVertexAlpha].map(Number),light:s}),c.bindVertexArray(t.array),c.drawArrays(t.isLines?c.LINES:c.TRIANGLES,0,t.count)}removeMesh(e){e.generation===o(N,this)&&(o(k,this).deleteVertexArray(e.array),o(k,this).deleteBuffer(e.buffer))}clear(e,t,{color:n,depth:r,stencil:i,obeys:s}){let c=o(k,this);if(c.bindFramebuffer(c.FRAMEBUFFER,a(R,this,_getHandle).call(this,e).frame),a(R,this,_unmask).call(this),s){if(n||r){a(R,this,_prepare).call(this,{target:e,view:t,scissor:null,stencil:{...s,fail:1,zFail:1,pass:1},texture:null,second:null,effect:`fill`,values:[],alphaTest:0,blend:null,testsDepth:!1,writesDepth:r,isCulled:!1,cullsClockwise:!1,isSmooth:{mag:!0,min:!0}},{matrix:E,normals:D,uv:D,color:n??[0,0,0,0],usesColor:[0,0],light:null}),n||c.colorMask(!1,!1,!1,!1);let i=O[0].slice();for(let e=2;e<i.length;e+=10)i[e]=1;a(R,this,_drawStream).call(this,i,c.TRIANGLES)}}else c.enable(c.SCISSOR_TEST),a(R,this,_setScissor).call(this,e,t),n&&c.clearColor(...n),i!==null&&c.clearStencil(i),c.clear((n?c.COLOR_BUFFER_BIT:0)|(r?c.DEPTH_BUFFER_BIT:0)|(i===null?0:c.STENCIL_BUFFER_BIT))}readPixels(e,t,n,r,i){let s=o(k,this),c=new Uint8Array(r*i*4);return s.bindFramebuffer(s.FRAMEBUFFER,a(R,this,_getHandle).call(this,e).frame),s.readPixels(t,n,r,i,s.RGBA,s.UNSIGNED_BYTE,c),c}encode(e,t,n,r,i=.9){let a=o(j,this).call(this,t,n);return a.getContext(`2d`).putImageData(new ImageData(new Uint8ClampedArray(e.buffer),t,n),0,0),u(a.toDataURL(`image/${r}`,i).split(`,`)[1])}blur(e,t,n){for(let r of[[t,0],[0,n]])a(R,this,_prepare).call(this,{target:e,view:{x:0,y:0,width:e.width,height:e.height},scissor:null,stencil:null,texture:e,second:null,effect:`blur`,values:r,alphaTest:0,blend:null,testsDepth:!1,writesDepth:!1,isCulled:!1,cullsClockwise:!1,isSmooth:{mag:!0,min:!0}},{matrix:E,normals:D,uv:D,color:[1,1,1,1],usesColor:[1,1],light:null}),a(R,this,_drawStream).call(this,O[0],o(k,this).TRIANGLES)}show(e,t){let n=o(k,this),{width:r,height:i}=a(R,this,_getHandle).call(this,e);o(A,this).width<r&&(o(A,this).width=r),o(A,this).height<i&&(o(A,this).height=i),a(R,this,_bind).call(this,0,e,{mag:!0,min:!0},null),n.bindFramebuffer(n.FRAMEBUFFER,null),n.viewport(0,o(A,this).height-i,r,i);for(let e of[n.SCISSOR_TEST,n.STENCIL_TEST,n.BLEND,n.DEPTH_TEST,n.CULL_FACE])n.disable(e);a(R,this,_unmask).call(this);let s=o(M,this);n.uniform1i(s.effect,e.isOpaque?w.opaque:w[``]),n.uniform1f(s.alphaTest,0),n.uniformMatrix4fv(s.matrix,!1,E),n.uniformMatrix3fv(s.uv,!1,D),n.uniform4fv(s.color,[1,1,1,1]),n.uniform2i(s.usesColor,1,1),n.uniform1i(s.isLit,0),a(R,this,_drawStream).call(this,O[1],n.TRIANGLES),t.width!==r&&(t.width=r),t.height!==i&&(t.height=i);let c=t.getContext(`2d`);c.globalCompositeOperation=`copy`,c.drawImage(o(A,this),0,0,r,i,0,0,r,i)}};function _createArray(e){let t=o(k,this),n=t.createVertexArray(),r=t.createBuffer();t.bindVertexArray(n),t.bindBuffer(t.ARRAY_BUFFER,r);let i=0;return Object.values(T).forEach((n,r)=>{i>=e||(t.enableVertexAttribArray(r),t.vertexAttribPointer(r,n,t.FLOAT,!1,e*4,i*4),i+=n)}),{array:n,buffer:r}}function _getHandle(e){if(e.handle?.generation===o(N,this))return e.handle;let t=o(k,this),{width:n,height:r,scale:i,isTarget:s,paint:c,picture:l}=e,u={generation:o(N,this),texture:t.createTexture(),width:n*i,height:r*i,frame:null,depth:null};if(e.handle=u,t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,u.texture),t.texStorage2D(t.TEXTURE_2D,1,t.RGBA8,u.width,u.height),l&&t.texSubImage2D(t.TEXTURE_2D,0,0,0,t.RGBA,t.UNSIGNED_BYTE,l),c){let e=new Uint8Array(u.width*u.height*4);for(let t=0;t<u.height;t+=1)for(let n=0;n<u.width;n+=1)e.set(c(n/Math.max(1,u.width-1),t/Math.max(1,u.height-1)),(t*u.width+n)*4);t.texSubImage2D(t.TEXTURE_2D,0,0,0,u.width,u.height,t.RGBA,t.UNSIGNED_BYTE,e)}return s&&(u.frame=t.createFramebuffer(),u.depth=t.createRenderbuffer(),t.bindFramebuffer(t.FRAMEBUFFER,u.frame),t.framebufferTexture2D(t.FRAMEBUFFER,t.COLOR_ATTACHMENT0,t.TEXTURE_2D,u.texture,0),t.bindRenderbuffer(t.RENDERBUFFER,u.depth),t.renderbufferStorage(t.RENDERBUFFER,t.DEPTH24_STENCIL8,u.width,u.height),t.framebufferRenderbuffer(t.FRAMEBUFFER,t.DEPTH_STENCIL_ATTACHMENT,t.RENDERBUFFER,u.depth),a(R,this,_unmask).call(this),t.disable(t.SCISSOR_TEST),t.clearColor(0,0,0,0),t.clearStencil(0),t.clear(t.COLOR_BUFFER_BIT|t.DEPTH_BUFFER_BIT|t.STENCIL_BUFFER_BIT)),u}function _getSampler(e,t){let n=`${e.mag} ${e.min} ${t}`,r=o(F,this).get(n);if(!r){let i=o(k,this);r=i.createSampler(),i.samplerParameteri(r,i.TEXTURE_MAG_FILTER,e.mag?i.LINEAR:i.NEAREST),i.samplerParameteri(r,i.TEXTURE_MIN_FILTER,e.min?i.LINEAR:i.NEAREST);for(let e of[i.TEXTURE_WRAP_S,i.TEXTURE_WRAP_T])i.samplerParameteri(r,e,t?i.CLAMP_TO_EDGE:i.REPEAT);o(F,this).set(n,r)}return r}function _bind(e,t,n,r){let i=o(k,this),s=a(R,this,_getHandle).call(this,t);t===r&&(s=a(R,this,_copy).call(this,s)),i.activeTexture(i.TEXTURE0+e),i.bindTexture(i.TEXTURE_2D,s.texture),i.bindSampler(e,a(R,this,_getSampler).call(this,n,t.clamps))}function _copy({width:e,height:t,frame:n}){let r=o(k,this);return(o(L,this)?.width!==e||o(L,this).height!==t)&&(o(L,this)&&r.deleteTexture(o(L,this).texture),i(L,this,{texture:r.createTexture(),width:e,height:t}),r.activeTexture(r.TEXTURE0),r.bindTexture(r.TEXTURE_2D,o(L,this).texture),r.texStorage2D(r.TEXTURE_2D,1,r.RGBA8,e,t)),r.bindFramebuffer(r.FRAMEBUFFER,n),r.activeTexture(r.TEXTURE0),r.bindTexture(r.TEXTURE_2D,o(L,this).texture),r.copyTexSubImage2D(r.TEXTURE_2D,0,0,0,0,0,e,t),o(L,this)}function _unmask(){let e=o(k,this);e.colorMask(!0,!0,!0,!0),e.depthMask(!0),e.stencilMask(255)}function _prepare(e,{matrix:t,normals:n,uv:r,color:i,usesColor:s,light:c}){let l=o(k,this),u=o(M,this),{target:d,view:f,scissor:p,stencil:m,blend:h,values:g}=e,_=[l.ZERO,l.ONE,l.DST_COLOR,l.ONE_MINUS_DST_COLOR,l.SRC_ALPHA,l.ONE_MINUS_SRC_ALPHA,l.DST_ALPHA,l.ONE_MINUS_DST_ALPHA,l.SRC_ALPHA_SATURATE,l.SRC_COLOR,l.ONE_MINUS_SRC_COLOR],v=[l.FUNC_ADD,l.FUNC_SUBTRACT,l.FUNC_REVERSE_SUBTRACT,l.MIN,l.MAX];a(R,this,_bind).call(this,0,e.texture??o(I,this),e.isSmooth,d),a(R,this,_bind).call(this,1,e.second??o(I,this),e.isSmooth,d);let y=a(R,this,_getHandle).call(this,d);if(l.bindFramebuffer(l.FRAMEBUFFER,y.frame),l.viewport(f.x*d.scale,f.y*d.scale,Math.max(0,f.width*d.scale),Math.max(0,f.height*d.scale)),a(R,this,_toggle).call(this,l.SCISSOR_TEST,p!==null),p&&a(R,this,_setScissor).call(this,d,p),a(R,this,_setStencil).call(this,m),a(R,this,_toggle).call(this,l.BLEND,h!==null),h){let[e,t,n,r=e,i=t,a=n]=h;l.blendFuncSeparate(...[e,t,r,i].map(e=>_[e]??l.ONE)),l.blendEquationSeparate(...[n,a].map(e=>v[e]??l.FUNC_ADD))}l.colorMask(!0,!0,!0,!0),a(R,this,_toggle).call(this,l.DEPTH_TEST,e.testsDepth||e.writesDepth),l.depthFunc(e.testsDepth?l.LEQUAL:l.ALWAYS),l.depthMask(e.writesDepth),a(R,this,_toggle).call(this,l.CULL_FACE,e.isCulled),l.cullFace(e.cullsClockwise?l.FRONT:l.BACK),l.uniform1i(u.effect,w[e.effect]),g.length&&l.uniform1fv(u.values,[...g,...Array(10).fill(0)].slice(0,10)),l.uniform1f(u.alphaTest,e.alphaTest),l.uniformMatrix4fv(u.matrix,!1,t),l.uniformMatrix3fv(u.normals,!1,n),l.uniformMatrix3fv(u.uv,!1,r),l.uniform4fv(u.color,i),l.uniform2i(u.usesColor,...s),l.uniform1i(u.isLit,+!!c),c&&l.uniform3fv(u.light,c.flat())}function _toggle(e,t){t?o(k,this).enable(e):o(k,this).disable(e)}function _setScissor({scale:e},{x:t,y:n,width:r,height:i}){o(k,this).scissor(Math.round(t*e),Math.round(n*e),Math.max(0,Math.round(r*e)),Math.max(0,Math.round(i*e)))}function _setStencil(e){let t=o(k,this);if(a(R,this,_toggle).call(this,t.STENCIL_TEST,e!==null),!e)return;let n=[t.NEVER,t.LESS,t.EQUAL,t.LEQUAL,t.GREATER,t.NOTEQUAL,t.GEQUAL,t.ALWAYS],r=[t.KEEP,t.ZERO,t.REPLACE,t.INCR,t.DECR,t.INVERT,t.INCR_WRAP,t.DECR_WRAP];t.stencilFunc(n[e.compare-1]??t.ALWAYS,e.reference,e.testMask),t.stencilOp(...[e.fail,e.zFail,e.pass].map(e=>r[e-1]??t.KEEP)),t.stencilMask(e.writeMask)}function _drawStream(e,t){let n=o(k,this);n.bindVertexArray(o(P,this).array),n.bindBuffer(n.ARRAY_BUFFER,o(P,this).buffer),n.bufferData(n.ARRAY_BUFFER,e,n.STREAM_DRAW),n.drawArrays(t,0,e.length/10)}function createCanvas(e,t){let n=document.createElement(`canvas`);return n.width=e,n.height=t,n}function createRenderer(e={}){let t=createWebGlDevice({createCanvas,onRestore:()=>n.forget()}),n=new d({device:t,painter:t&&l(createCanvas),...e});return n}var readPicture=e=>createImageBitmap(new Blob([e]),{premultiplyAlpha:`none`}),z=`sf_filedata/`;async function loadStarfallFiles(e){let t=new Map,n=new Set,r=new m([],(r,i,a)=>{r.startsWith(z)&&(i===null?(t.delete(r),n.add(r),e.remove([r]).catch(e=>console.error(`Cannot remove "${r}":`,e)).finally(()=>n.delete(r))):(n.delete(r),e.write(r,f(p(i)),a),t.set(r,e.find(r).updatedAt)))}),update=async()=>{let i=new Map(e.list(z).map(({path:e,updatedAt:t})=>[e.toLowerCase(),t]));for(let e of[...t.keys()].filter(e=>!i.has(e)))t.delete(e),r.load(e,null);await Promise.all([...i].map(async([i,a])=>{if(t.get(i)===a||n.has(i))return;t.set(i,a);let o=await e.readBytes(i);o&&t.get(i)===a&&r.load(i,{data:o,time:Math.floor(a/1e3)})}))};return await e.ready,await update(),e.subscribe(()=>update().catch(e=>console.error(`Cannot read the files of Starfall:`,e))),r}var createPageStarfall=({scripts:e,userFiles:t,...n})=>new Starfall({loadLua:s,loadScripts:()=>e.loadScripts(),loadFiles:()=>loadStarfallFiles(t),createRenderer:()=>createRenderer(),readPicture,...n});export{createRenderer as n,readPicture as r,createPageStarfall as t};