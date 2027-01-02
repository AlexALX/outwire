import{t as e}from"./rolldown-runtime-Bl3UH0_7.js";import{h as t}from"./quotas-BCyR06cm.js";import{i as n,n as r,t as i}from"./classPrivateFieldGet2-BvKIeEfJ.js";import{f as a,i as o,n as s,o as c,r as l,s as u,w as d}from"./saved_settings-BuKwm4Rb.js";(function polyfill(){let e=document.createElement(`link`).relList;if(e&&e.supports&&e.supports(`modulepreload`))return;for(let e of document.querySelectorAll(`link[rel="modulepreload"]`))processPreload(e);new MutationObserver(e=>{for(let t of e)if(t.type===`childList`)for(let e of t.addedNodes)e.tagName===`LINK`&&e.rel===`modulepreload`&&processPreload(e)}).observe(document,{childList:!0,subtree:!0});function processPreload(e){var t;if(e.ep)return;e.ep=!0;let n=(t={},e.integrity&&(t.integrity=e.integrity),e.referrerPolicy&&(t.referrerPolicy=e.referrerPolicy),t.credentials=e.crossOrigin===`use-credentials`?`include`:e.crossOrigin===`anonymous`?`omit`:`same-origin`,t);fetch(e.href,n)}})();var f=[`h3`,`h4`,`h5`],p=6,m=2e3,h=[[`**`,`strong`],[`~~`,`del`],[`*`,`em`]],g=/\[([^[\]\n]{1,300})\]\(([^()\s]{1,2000})\)/y,_=/https?:\/\/[^\s<>"'`*[\]()]+/y,v=/[.,;:!?]+$/,y=/\[color=(#?\w{1,20})\]/iy,b=/\\\[|\[(\/?)color(?:=#?\w{1,20})?\]/gi,x={red:`#f06060`,orange:`#f0a050`,yellow:`#e6cf5c`,green:`#4ac274`,cyan:`#50d0d0`,blue:`#5a9cf0`,purple:`#a08cf0`,pink:`#e07ab8`,gray:`#9a9a9a`,white:`#ffffff`};function findColorEnd(e,t){let n=1;b.lastIndex=t;for(let t=b.exec(e);t;t=b.exec(e))if(t[0]!==`\\[`&&!(n+=t[1]?-1:1))return t;return null}function readAddress(e){if(e.length>m||!URL.canParse(e))return null;let{protocol:t,href:n}=new URL(e);return t===`https:`||t===`http:`?n:null}var createLink=(e,t)=>({tag:`a`,text:e,attrs:{href:t,target:`_blank`,rel:`noopener noreferrer nofollow`,"data-hint":t}}),matchAt=(e,t,n)=>(e.lastIndex=n,e.exec(t));function findEnd(e,t,n){if(/^\s|^$/.test(e.slice(n,n+1)))return-1;for(let r=e.indexOf(t,n+1);r>=0;r=e.indexOf(t,r+1))if(!/\s/.test(e[r-1]))return r;return-1}function parseInline(e,n=0){let r=[],i=new Set,a=``,flush=()=>{a.split(`
`).forEach((e,t)=>{t&&r.push({tag:`br`}),e&&r.push({tag:`span`,text:e})}),a=``},add=e=>{flush(),r.push(e)},readMark=r=>{if(e[r]==="`"){let t=i.has("`")?-1:e.indexOf("`",r+1);return t<0&&i.add("`"),t<=r+1?0:(add({tag:`code`,text:e.slice(r+1,t)}),t+1)}let a=e[r]===`[`&&matchAt(g,e,r);if(a){let e=readAddress(a[2]);return e?(add(createLink(a[1],e)),r+a[0].length):0}let o=n<p&&e[r]===`[`&&matchAt(y,e,r);if(o){let i=function readColor(e){let n=e.toLowerCase();return Object.hasOwn(x,n)?x[n]:t(/^#\w{3}$/.test(n)?n.replace(/\w/g,`$&$&`):n)}(o[1]),a=r+o[0].length,s=i&&findColorEnd(e,a);return s?(add({tag:`span`,attrs:{style:`color: ${i}`},children:parseInline(e.slice(a,s.index),n+1)}),s.index+s[0].length):0}if(e[r]===`h`&&!/\w/.test(e[r-1]??``)){let t=matchAt(_,e,r)?.[0].replace(v,``),n=t&&readAddress(t);return n?(add(createLink(t,n)),r+t.length):0}let[s,c]=h.find(([t])=>e.startsWith(t,r))??[];if(!s||n>=p||i.has(s))return 0;let l=r+s.length,u=findEnd(e,s,l);return u<0?(/\S/.test(e[l]??``)&&i.add(s),0):(add({tag:c,children:parseInline(e.slice(l,u),n+1)}),u+s.length)};for(let t=0;t<e.length;){if(e[t]===`\\`&&/[\\`*~[\]#-]/.test(e[t+1]??``)){a+=e[t+1],t+=2;continue}let n=readMark(t);n||(a+=e[t]),t=n||t+1}return flush(),r}var S=[[`ul`,/^\s{0,8}[-*]\s+(\S.*)$/],[`ol`,/^\s{0,8}\d{1,4}[.)]\s+(\S.*)$/]];function readLine(e){if(/^\s*$/.test(e))return{type:`empty`};if(/^```/.test(e))return{type:`code`};if(/^\s*(?:-{3,}|\*{3,})\s*$/.test(e))return{type:`line`};let t=/^(#{1,3})\s+(\S.*)$/.exec(e);if(t)return{type:`heading`,tag:f[t[1].length-1],text:t[2].trimEnd()};for(let[t,n]of S){let r=n.exec(e);if(r)return{type:`item`,tag:t,text:r[1].trimEnd()}}return null}function parseMarkup(e){let t=String(e??``).replace(/\r\n?/g,`
`).split(`
`),n=[],r=[],endParagraph=()=>{r.length&&n.push({tag:`p`,children:parseInline(r.join(`
`))}),r=[]};for(let e=0;e<t.length;e++){let i=readLine(t[e]);if(!i){r.push(t[e].trim());continue}endParagraph();let{type:a,tag:o,text:s}=i;if(a===`line`&&n.push({tag:`hr`}),a===`heading`&&n.push({tag:o,children:parseInline(s)}),a===`item`&&((n.at(-1)?.tag!==o||readLine(t[e-1])?.type!==`item`)&&n.push({tag:o,children:[]}),n.at(-1).children.push({tag:`li`,children:parseInline(s)})),a===`code`){let r=e+1;do e+=1;while(e<t.length&&!/^```/.test(t[e]));n.push({tag:`pre`,text:t.slice(r,e).join(`
`)})}}return endParagraph(),n}function getNodeText({tag:e,text:t,children:n=[],attrs:r}){return e===`br`?`
`:e===`hr`?`---`:e===`ul`||e===`ol`?n.map((t,n)=>`${e===`ul`?`-`:`${n+1}.`} ${getNodeText(t)}`).join(`
`):e===`a`&&!/^https?:/.test(t)?`${t} (${r.href})`:t??n.map(getNodeText).join(``)}var toPlainText=e=>parseMarkup(e).map(getNodeText).join(`

`),drawFooter=(e,t)=>`
  <footer class="window-footer">
    <button type="button" data-close="">Cancel</button>
    <button type="button" class="${t}" data-close="apply">${l(e)}</button>
  </footer>`;async function ask(e,t,n){let r=c(`window window--narrow`,e,t),i=a(r);n(r).focus();let o=await i===`apply`;return r.remove(),o}function showMessage({title:e,text:t,icon:n=`help`}){return ask(e,`
    ${u({icon:n,title:e,tone:`warn`})}
    <div class="window-form"><p class="window-text">${l(t)}</p></div>
    <footer class="window-footer"><button type="button" class="primary" data-close="">Close</button></footer>`,e=>e.querySelector(`.window-footer button`))}function askConfirm({title:e,text:t,apply:n,icon:r=`help`,isDanger:i=!1}){return ask(e,`
    ${u({icon:r,title:e,tone:i?`danger`:``})}
    <div class="window-form"><p class="window-text">${l(t)}</p></div>
    ${drawFooter(n,i?`danger`:`primary`)}`,e=>e.querySelector(`[data-close=apply]`))}function askLeave(e){let t=`Leave This Page?`;return ask(t,`
    ${u({icon:`external`,title:t,note:`The link leads to another site`})}
    <div class="window-form">
      <div class="leave-address">
        ${d(`globe`)}
        <strong>${l(new URL(e).host)}</strong>
        <small>${l(e)}</small>
      </div>
      <p class="leave-warning">This site has nothing to do with this project. You open it at your own risk.</p>
    </div>
    ${drawFooter(`Open the Link`,`primary`)}`,e=>e.querySelector(`[data-close=apply]`))}async function askText({title:e,label:t,value:n=``,apply:r,icon:i=`edit`}){let a=`
    ${u({icon:i,title:e})}
    <form class="window-form" novalidate>
      <label class="window-field">${l(t)}<input name="text" type="text" autocomplete="off" spellcheck="false" /></label>
    </form>
    ${drawFooter(r,`primary`)}`,o=null;return await ask(e,a,e=>{let t=e.querySelector(`form`);return t.addEventListener(`submit`,t=>{t.preventDefault(),e.close(`apply`)}),o=t.elements.text,o.value=n,o.select(),o})?o.value:null}function createElement({tag:e,text:t,children:n=[],attrs:r={}}){let i=document.createElement(e);for(let[e,t]of Object.entries(r))i.setAttribute(e,t);return i.append(...t===void 0?[]:[t],...n.map(createElement)),i}function showMarkup(e,t){e.replaceChildren(...parseMarkup(t).map(createElement))}function guardLinks(e){let t=!1,onClick=async e=>{let n=e.button===2?null:e.target.closest?.(`.markup:not(.is-own) a[href]`);if(n&&(e.preventDefault(),e.stopPropagation(),!t)){t=!0;try{let{href:e}=n;await askLeave(e)&&window.open(e,`_blank`,`noopener,noreferrer`)}finally{t=!1}}};e.addEventListener(`click`,onClick,!0),e.addEventListener(`auxclick`,onClick,!0)}var C=`What's New`,w=`
  ${u({icon:`message`,title:C})}
  <div class="window-form news-list" tabindex="0"></div>
  <footer class="window-footer"><button type="button" class="primary" data-close="">Close</button></footer>`;function parseNews(e){return e.replaceAll(`\r
`,`
`).split(/^##[ \t]+(?=\S)/m).slice(1).map(e=>{let[t,...n]=e.split(`
`),r=t.trim();return{version:r.split(/\s/)[0].replace(/^v(?=\d)/,``),title:r,text:n.join(`
`).trim()}})}function getUnseenNews(e,t){let n=e.findIndex(({version:e})=>e===t);return e.slice(0,n<0?1:n)}async function loadNews(){try{let e=await fetch(`./CHANGELOG.md`,{cache:`no-cache`});return e.ok?parseNews(await e.text()):[]}catch{return[]}}async function showNews(e){let t=c(`window about-modal`,C,w);o(t);let n=t.querySelector(`.news-list`);for(let{title:t,text:r}of e){let e=document.createElement(`h3`),i=document.createElement(`div`);e.textContent=t,i.className=`markup is-own`,showMarkup(i,r),n.append(e,i)}e.length||(n.textContent=`The list of changes could not be loaded.`);let r=a(t);t.querySelector(`.window-footer button`).focus({preventScroll:!0}),await r,t.remove()}var T={editor:{title:`E2 Editor`,icon:`chip`,tone:`e2`,note:`Write and run Expression 2 code`,text:`An editor for Expression 2, the language of Wiremod chips in Garry's Mod. The code runs right here in the browser, without the game.`,points:[`Run one chip and see its console, chat, variables and errors`,`Look up functions in the E2 Helper, with suggestions while you type`,`Take codes out of AdvDupe2 files, and put changed ones back`]},starfall:{title:`Starfall Editor`,icon:`chip`,tone:`starfall`,note:`Write and run Starfall code`,text:`An editor for Starfall, the Lua of the StarfallEx addon for Garry's Mod. The original code of StarfallEx runs the chips right here in the browser, without the game.`,points:[`Run one chip and see its console, chat and errors`,`Look up functions in the Starfall Helper, with suggestions while you type`,`Link chips to screens and HUDs on the page "Outwire Nodes", which shows what they draw`]},nodes:{title:`Outwire Nodes`,icon:`logo`,tone:`logic`,note:`Build circuits of chips and components`,text:`A canvas for circuits of Wiremod and StarfallEx: put E2 and Starfall chips, gates, screens, buttons, drives and other components on it, wire them together and see them work.`,points:[`Watch the values on ports and wires while the circuit runs`,`Save circuits and parts of them as blueprints`,`Open AdvDupe2 files of the game as circuits, and export them again`]},tests:{title:`E2 Tests`,icon:`flask`,tone:`screen`,note:`Check that E2 works as in the game`,text:`A page for the development of this project. It runs scripts that compare the language and its functions with what Wiremod does.`,points:[`Run all tests, one folder or a single one`,`Read the source of a test beside its result, or open it in the editor`,`Run the unit tests too, if the page comes from the local server`]}},E={name:`Outwire`,text:`Expression 2 (E2JS) and other parts of Wiremod, rewritten in JavaScript for the browser. Starfall chips run the original Lua code of StarfallEx.`,limits:`Not all functions of E2 and Starfall are available: only the chips and their components are here, not the game around them. There is no physics or damage, and there are no vehicles, NPCs, bots or other players.`,links:[{icon:`code`,title:`Project`,note:`Source code`,href:`https://github.com/AlexALX/outwire`},{icon:`chat`,title:`Report an Issue`,note:`Bugs and proposals`,href:`https://github.com/AlexALX/outwire/issues`}],author:{icon:`user`,title:`Made by AlexALX`,note:`© 2026`,href:`https://github.com/AlexALX`},purpose:{icon:`board`,title:`ALX PC and ALX OS`,note:`A computer made of E2 chips, and its system`,href:`https://github.com/AlexALX/wiremod_e2_os`},originals:[{icon:`chip`,title:`Wiremod`,note:`Expression 2 and parts`,href:`https://github.com/wiremod/wire`},{icon:`code`,title:`StarfallEx`,note:`Starfall chips`,href:`https://github.com/thegrb93/StarfallEx`}],duplicator:{icon:`package`,title:`AdvDupe2`,note:`Advanced Duplicator 2`,href:`https://github.com/wiremod/advdupe2`},disclaimer:`This is an unofficial fan project. It is not affiliated with or endorsed by Facepunch Studios or Garry's Mod.`};function drawLink({icon:e,title:t,note:n,href:r}){let i=`${d(e)}<span><strong>${t}</strong><small>${r?n:`${n}, link coming soon`}</small></span>`;return r?`<a href="${r}" target="_blank" rel="noopener noreferrer">${i}${d(`external`)}</a>`:`<div class="is-missing">${i}</div>`}function drawAbout(e){let{title:t,icon:n,tone:r,note:i,text:a,points:o}=T[e];return`
    ${u({icon:n,title:t,note:i,tone:r})}
    <div class="window-form">
      <p class="window-text">${a}</p>
      <ul class="about-points">${o.map(e=>`<li>${e}</li>`).join(``)}</ul>
      <section class="about-project">
        <h3>About ${E.name} <small data-version></small></h3>
        <p class="window-text">${E.text}</p>
        <p class="window-text">${E.limits}</p>
        <div class="about-links">${E.links.map(drawLink).join(``)}</div>
        <div class="about-links">${drawLink(E.author)}</div>
        <h4>Made to run</h4>
        <div class="about-links">${drawLink(E.purpose)}</div>
        <h4>Based on</h4>
        <div class="about-links">${E.originals.map(drawLink).join(``)}</div>
        <div class="about-links">${drawLink(E.duplicator)}</div>
        <p class="window-note">${E.disclaimer}</p>
      </section>
    </div>
    <footer class="window-footer"><button type="button" data-news>What's New</button><button type="button" class="primary" data-close="">Close</button></footer>`}function formatVersion(e){let t=e.replace(/^\uFEFF/,``).trim().split(/\r?\n/)[0].trim();return/^\d/.test(t)?`v${t}`:t}async function showVersion(e){try{let t=await fetch(`./ver.txt`,{cache:`no-cache`});t.ok&&(e.textContent=formatVersion(await t.text()))}catch{}}function attachAbout(e){let t=null;document.addEventListener(`click`,n=>{n.target.closest?.(`[data-about]`)&&(t||(t=c(`window about-modal`,`About ${T[e].title}`,drawAbout(e)),o(t),t.querySelector(`[data-news]`).onclick=async()=>showNews(await loadNews())),t.open||(a(t),showVersion(t.querySelector(`[data-version]`)),t.querySelector(`.window-footer .primary`).focus({preventScroll:!0}),t.querySelector(`.window-form`).scrollTop=0))})}function createTopLayer(e){let t=typeof e.showPopover==`function`;t?e.popover=`manual`:e.hidden=!0;let n=!1;return{get isOpen(){return n},show(){if(n)return;if(n=!0,e.classList.add(`is-open`),t)return e.showPopover();let r=e.ownerDocument,i=[...r.querySelectorAll(`dialog[open]`)].at(-1)??r.body;e.parentNode!==i&&i.append(e),e.hidden=!1},hide(){n&&(n=!1,e.classList.remove(`is-open`),t?e.hidePopover():e.hidden=!0)}}}var D=450,O=300,k=8,A=6,j=Object.freeze({x:70,y:22}),M=e((e,t,n)=>Math.max(t,Math.min(n,e)),`clamp`);function placeHint(e,t,n,r){let i=Math.max(t.left,e.x-j.x),a=Math.min(t.right,e.x+j.x),o=Math.max(t.top,e.y-j.y),s=Math.min(t.bottom,e.y+j.y),c=s+k+n.height+A<=r.height;return{left:M((i+a-n.width)/2,A,Math.max(A,r.width-n.width-A)),top:c?s+k:Math.max(A,o-k-n.height)}}function attachHints(){let e=document.createElement(`div`);e.className=`hint`,e.role=`tooltip`;let t=document.createElement(`span`),n=document.createElement(`kbd`);e.append(t,n),document.body.append(e);let r=createTopLayer(e),i=null,a=null,o=0,s=-1/0,hide=()=>{clearTimeout(o),r.isOpen&&(r.hide(),s=performance.now())},show=()=>{let{hint:o=``,hintKey:s=``}=i.dataset;if(!o||!i.isConnected)return;t.textContent=o,n.textContent=s,n.hidden=!s,r.show();let{offsetWidth:c,offsetHeight:l}=e,{left:u,top:d}=placeHint(a,i.getBoundingClientRect(),{width:c,height:l},{width:innerWidth,height:innerHeight});e.style.left=`${u}px`,e.style.top=`${d}px`},setTarget=e=>{e!==i&&(hide(),i=e,e?.dataset.hint&&(o=setTimeout(show,performance.now()-s<O?0:D)))},onMove=e=>{a={x:e.clientX,y:e.clientY}};document.addEventListener(`pointerover`,e=>{onMove(e),setTarget(e.buttons||e.pointerType===`touch`?null:e.target.closest?.(`[data-hint]`)??null)}),document.addEventListener(`pointermove`,onMove,{passive:!0}),document.documentElement.addEventListener(`pointerleave`,()=>setTarget(null));for(let e of[`pointerdown`,`keydown`,`wheel`])document.addEventListener(e,hide,{capture:!0,passive:!0});window.addEventListener(`blur`,hide)}var N=`head > meta[http-equiv="Content-Security-Policy"][content*="script-src"]`;function removeLoadNote(){if(document.documentElement.dataset.oldBrowser!==void 0)throw Error(`This browser is too old for this page`);let e=document.getElementById(`load-note`);if(!document.querySelector(N))throw e.textContent=`The page was stopped, because its security policy has not loaded. Reload the page to try it again.`,e.classList.add(`is-shown`),Error(`The page has no policy for its scripts`);e.remove(),document.querySelector(`.page`).classList.remove(`is-loading`)}var P={types:`
    angle array bone collision complex damage effect egpobject entity function gtable matrix matrix2 matrix4
    movedata normal number quaternion ranger string table usercmd vector vector2 vector4 void wirelink
  `,functions:`
    aabbMax aabbMin aabbSize aabbWorldMax aabbWorldMin aabbWorldSize abs accountID acos acosr add adj aimEntity
    aimNormal aimPos airDensity ang angSpeedLimit angVel angVelVector angle angles angnorm applyAngForce
    applyForce applyOffsetForce applyTorque arg armor array asin asinr assert assertSoft atan atan2 atanr average
    axis bAnd bNot bOr bRol bRor bShar bShl bShr bSwap bToBit bToHex bXor ballsocket bearing bezier bone boneCount
    boneFreeze boneGravity boneManipulate bones boxCenter boxCenterW boxMax boxMin boxSize broadcastRemoteEvent
    canMakeUnbreakable canSetName cbrt ceil changed chatClk children clamp clear clearLinks clipFromTypeid
    clipToTypeid clk clkName clone collision column comp complex compress concat concmd conj constraintBreak
    containsPoint convar convarnum convertUnit copy copyFrom cos cosh coshr cosr cot coth cothr cotr count
    cpuUsage createWire createWirelink creationID creationTime cross csc csch cschr cscr csqrt curtime damage date
    dateUTC deathClk deaths decompress dehomogenized deleteWire deltaTime deparent det diagonal difference
    distance distance2 distanceLeftSolid dot draw driver dsClearGroups dsClk dsClkName dsGetAngle dsGetArray
    dsGetBone dsGetCollision dsGetComplex dsGetDamage dsGetEffect dsGetEgpobject dsGetEntity dsGetFunction
    dsGetGroup dsGetGroups dsGetHash dsGetMatrix dsGetMatrix2 dsGetMatrix4 dsGetMovedata dsGetNumber
    dsGetQuaternion dsGetRanger dsGetScope dsGetSender dsGetString dsGetTable dsGetType dsGetUsercmd dsGetVector
    dsGetVector2 dsGetVector4 dsGetWirelink dsJoinGroup dsLeaveGroup dsProbe dsSend dsSendDirect dsSetScope duped
    dupefinished e easeInBack easeInBounce easeInCirc easeInCubic easeInElastic easeInExpo easeInOutBack
    easeInOutBounce easeInOutCirc easeInOutCubic easeInOutElastic easeInOutExpo easeInOutQuad easeInOutQuart
    easeInOutQuint easeInOutSine easeInQuad easeInQuart easeInQuint easeInSine easeOutBack easeOutBounce
    easeOutCirc easeOutCubic easeOutElastic easeOutExpo easeOutQuad easeOutQuart easeOutQuint easeOutSine effect
    effectCanPlay egp3DTracker egpAddVertices egpAlign egpAlpha egpAngle egpBox egpBoxOutline egpBytesLeft
    egpCanSendUmsg egpCircle egpCircleOutline egpClear egpClearQueue egpColor egpColor4 egpConnectedUsers egpCopy
    egpCursor egpDrawTopLeft egpFidelity egpFiltering egpFont egpGlobalFiltering egpGlobalPos egpGlobalVertices
    egpHasObject egpHudEnable egpHudToggle egpLine egpLineStrip egpLoadFrame egpMaterial egpMaterialFromScreen
    egpMaxObjects egpMaxUmsgPerSecond egpNumObjects egpObjectContainsPoint egpObjectIndexes egpObjectType
    egpObjectTypes egpOrder egpOrderAbove egpOrderBelow egpOrigin egpParent egpParentToCursor egpPoly
    egpPolyOutline egpPos egpQueue egpQueueClk egpQueueClkPly egpQueuePlayer egpQueueScreen egpQueueScreenWirelink
    egpRadius egpRemove egpResolution egpRoundedBox egpRoundedBoxOutline egpRunOnQueue egpSaveFrame egpScale
    egpScrH egpScrSize egpScrW egpSetText egpSize egpSizeNum egpText egpTextLayout egpToWorld egpTrackerParent
    egpTriangle egpTriangleOutline egpUnParent egpVertices egpWedge egpWedgeOutline egpobject ejectPod element
    elevation emitSound emitSoundStop enableConstraintUndo entities entity entityNewVelocity
    entityOldAngularVelocity entityOldVelocity entitySurfaceProps error exists exit exp explode explodeRE eye
    eyeAngles eyeAnglesVehicle eyeTrace eyeTraceCursor factorial fileAppend fileCanList fileCanLoad fileCanWrite
    fileClk fileList fileListClk fileListQueued fileLoad fileLoadQueued fileLoaded fileLoadedList fileLoading
    fileLoadingList fileMaxSize fileName fileRead fileReadList fileStatus fileWrite fileWriteQueued find
    findAllowBlockedClasses findAllowClass findAllowEntities findAllowEntity findAllowModel findAllowPlayer
    findAllowPlayerProps findByClass findByModel findByName findCanQuery findClearBlackClassList
    findClearBlackEntityList findClearBlackList findClearBlackModelList findClearBlackPlayerPropList
    findClearWhiteClassList findClearWhiteEntityList findClearWhiteList findClearWhiteModelList
    findClearWhitePlayerPropList findClipFromBox findClipFromClass findClipFromEntities findClipFromEntity
    findClipFromModel findClipFromName findClipFromPlayerProps findClipFromSphere findClipToBox findClipToClass
    findClipToEntities findClipToEntity findClipToModel findClipToName findClipToPlayerProps findClipToRegion
    findClipToSphere findClosest findCount findDisallowClass findDisallowEntities findDisallowEntity
    findDisallowModel findDisallowPlayer findDisallowPlayerProps findExcludeClass findExcludeEntities
    findExcludeEntity findExcludeModel findExcludePlayer findExcludePlayerProps findInBox findInCone findInSphere
    findIncludeClass findIncludeEntities findIncludeEntity findIncludeModel findIncludePlayer
    findIncludePlayerProps findMax findPlayerByName findPlayerBySteamID findPlayerBySteamID64 findRE findResult
    findSortByDistance findToArray findToTable findUpdateRate first flip floor format forward frac fraction
    fractionLeftSolid frags frexp friends fromModelBone fromUnit function gDeleteAllAng gDeleteAllEnt
    gDeleteAllNum gDeleteAllStr gDeleteAllVec gDeleteAng gDeleteEnt gDeleteNum gDeleteStr gDeleteVec gGetAng
    gGetEnt gGetGroup gGetNum gGetShare gGetStr gGetVec gRemoveAll gRemoveAllAngles gRemoveAllArrays
    gRemoveAllBones gRemoveAllCollisions gRemoveAllComplexs gRemoveAllDamages gRemoveAllEffects
    gRemoveAllEgpobjects gRemoveAllEntitys gRemoveAllFunctions gRemoveAllMatrix2s gRemoveAllMatrix4s
    gRemoveAllMatrixs gRemoveAllMovedatas gRemoveAllNumbers gRemoveAllQuaternions gRemoveAllRangers
    gRemoveAllStrings gRemoveAllTables gRemoveAllUsercmds gRemoveAllVector2s gRemoveAllVector4s gRemoveAllVectors
    gRemoveAllWirelinks gResetGroup gSetAng gSetEnt gSetGroup gSetNum gSetStr gSetVec gShare gTable gTableSafe
    gamemode getAlpha getAngle getBoneName getClass getCode getCodeIncludes getCollisionGroup getColor getColor4
    getConnectedEntities getConstraints getExtensionStatus getExtensions getFidelity getForwardMove
    getForwardSpeed getMaterial getMaxSpeed getModelRadius getModelScale getMouseDeltaX getMouseDeltaY
    getMoveAngles getMoveType getName getObjectType getOrder getParameterTypes getPlayerColor getPos getPosAng
    getRadius getRenderFX getRenderMode getReturnType getSideMove getSideSpeed getSize getSizeNum getSkin
    getSkinCount getSolid getSubMaterial getTimers getUpMove getUpSpeed getUserGroup getVertices getWeaponColor
    getWireInputs getWireOutputs globalPos globalVertices gmatch gravity gtable hardQuota hasConstraints hasInput
    hasOutput hash hashCRC hashMD5 hashNoComments hashSHA1 hashSHA256 heading health height hide hideChat hint
    hintDriver hispeedReturnValue hispeedSetError hit hitEntity hitEntityNewVelocity hitEntityOldAngularVelocity
    hitEntityOldVelocity hitEntitySurfaceProps hitGroup hitNormal hitPos hitSky hitSpeed hitTexture hitWorld
    holoAlpha holoAmount holoAng holoAnim holoAnimLength holoAnimNum holoBodygroup holoBodygroups holoBoneAng
    holoBonePos holoBoneScale holoBonemerge holoCanCreate holoClearPoses holoClip holoClipEnabled
    holoClipsAvailable holoColor holoCreate holoDelete holoDeleteAll holoDisableShading holoEntity
    holoGetAnimFrame holoGetAnimGroundSpeed holoGetAnims holoGetPose holoGetPoseRange holoGetPoses holoIndex
    holoInvertModel holoLocalAng holoLocalPos holoMaterial holoMaxAmount holoModel holoModelAny holoModelList
    holoParent holoParentAttachment holoParentBone holoPlayerColor holoPos holoRemainingSpawns holoRenderFX
    holoReset holoScale holoScaleUnits holoSetAnimFrame holoSetAnimSpeed holoSetPose holoShadow holoSkin
    holoUnparent holoVisible hostip hostname hsl2rgb hsv2rgb httpCanRequest httpClk httpData httpRequest
    httpRequestUrl httpSuccess httpUrlDecode httpUrlEncode hydraulic i id identity identity2 identity4 imag
    inGodMode inNoclip inVehicle index indexOf inertia inf inputClk inputClkName inputType inputs inrange
    insertAngle insertArray insertBone insertCollision insertComplex insertDamage insertEffect insertEgpobject
    insertEntity insertFunction insertMatrix insertMatrix2 insertMatrix4 insertMovedata insertNumber
    insertQuaternion insertRanger insertString insertTable insertUsercmd insertVector insertVector2 insertVector4
    insertWirelink int intersect interval inv inverseA invert ioGetInputAngle ioGetInputArray ioGetInputBone
    ioGetInputCollision ioGetInputComplex ioGetInputDamage ioGetInputEffect ioGetInputEgpobject ioGetInputEntity
    ioGetInputFunction ioGetInputMatrix ioGetInputMatrix2 ioGetInputMatrix4 ioGetInputMovedata ioGetInputNumber
    ioGetInputQuaternion ioGetInputRanger ioGetInputString ioGetInputTable ioGetInputUsercmd ioGetInputVector
    ioGetInputVector2 ioGetInputVector4 ioGetInputWirelink ioInputEntity ioOutputEntities ioSetOutput isAdmin
    isAlive isAsleep isBot isConstrained isConstrainedTo isCrouch isDedicated isFlashlightOn isFrozen
    isGravityEnabled isHiSpeed isInWorld isLan isNPC isNextBot isOnFire isOnGround isPenetrating isPlayer
    isPlayerHolding isRagdoll isSinglePlayer isSolid isSpeaking isSteamFriend isStrict isSuperAdmin
    isTrackingCollision isTyping isUnderWater isValid isValidPhysics isVehicle isVisible isWeapon isWeldedTo
    isWorld isfinite isinf isnan j jsonDecode jsonEncode jsonError k keyAttack1 keyAttack2 keyBack keyClk
    keyClkPressed keyClkPressedBind keyDuck keyForward keyJump keyLeft keyLeftTurn keyPressed keyReload keyRight
    keyRightTurn keySprint keyUse keyWalk keyZoom keys killPod last lastConnectedPlayer lastDeathAttacker
    lastDeathInflictor lastDeathTime lastDeathVictim lastDisconnectedPlayer lastSaid lastSaidTeam lastSaidWhen
    lastSpawnTime lastSpawnedPlayer lastSpoke left length length2 lerp linkTo ln lockPod log log10 log2 lower
    mRotation makeStatue map mapCreationID mass massCenter massCenterL matType match matchFirst matrix matrix2
    matrix4 max maxFrictionMass maxHealth maxIndex maxOfType maxPlayers maxVec maxquota merge min minFrictionMass
    minIndex minVec minquota mix mod model modify modifyChat movedata name ncount nearestPoint nlerp noCollide
    noCollideAll nobone noegpobject noentity noranger normalized nowirelink numPlayers number opcounter ops
    ourNewVelocity ourOldAngularVelocity ourOldVelocity ourSurfaceProps outerProduct outputType outputs owner
    parent parentBone parentIndex parentTo parentToAttachment parentToCursor passenger perf pi ping pitch play
    player playerCanPrint playerConnectClk playerDamage playerDisconnectClk players playersAdmins
    playersSuperAdmins podSetName podStripWeapons pointContents pointContentsArray pointHasContent pop popAngle
    popArray popBone popCollision popComplex popDamage popEffect popEgpobject popEntity popFunction popMatrix
    popMatrix2 popMatrix4 popMovedata popNumber popQuaternion popRanger popString popTable popUsercmd popVector
    popVector2 popVector4 popWirelink pos position positionLeftSolid positive print printCaption printColor
    printColorC printColorDriver printDriver printTable propBreak propCanCreate propCanSetDupeable propDelete
    propDeleteAll propDissolve propDrag propDraw propFreeze propGetElasticity propGetFriction propGravity
    propInertia propIsBreakable propIsDupeable propMakeBreakable propMakePersistent propManipulate propNoDupe
    propNotSolid propPhysicalMaterial propSetAngVelocity propSetAngVelocityInstant propSetBuoyancy
    propSetElasticity propSetFriction propSetVelocity propSetVelocityInstant propShadow propSleep propSpawn
    propSpawnEffect propSpawnUndo propStatic pushAngle pushArray pushBone pushCollision pushComplex pushDamage
    pushEffect pushEgpobject pushEntity pushFunction pushMatrix pushMatrix2 pushMatrix4 pushMovedata pushNumber
    pushQuaternion pushRanger pushString pushTable pushUsercmd pushVector pushVector2 pushVector4 pushWirelink
    qMod qRotation qi qj qk quat quaternion radius ragdollFreeze ragdollGetAng ragdollGetPose ragdollSetAng
    ragdollSetPos ragdollSetPose randint random randvec randvec2 randvec4 ranger rangerAngle rangerAngleHull
    rangerDefaultZero rangerFilter rangerFlags rangerHitEntities rangerHitWater rangerHull rangerIgnoreWorld
    rangerOffset rangerOffsetHull rangerPersist rangerReset rangerWhitelist readArray readCell readString real
    realtime remap remoteSetCode remoteUpload remove removeAngle removeArray removeBone removeCollision
    removeComplex removeDamage removeEffect removeEgpobject removeEntity removeFunction removeMatrix removeMatrix2
    removeMatrix4 removeMovedata removeNumber removeQuaternion removeRanger removeString removeTable removeUsercmd
    removeVector removeVector2 removeVector4 removeWirelink removing repeat replace replaceRE reposition rerotate
    reset reverse rgb2digi rgb2hsl rgb2hsv right roll root rope rotate rotateAroundAxis rotationAngle rotationAxis
    rotationMatrix rotationVector round row rowMatrix rowMatrix2 rowMatrix4 runOnChat runOnDeath runOnFile
    runOnHTTP runOnKeys runOnLast runOnList runOnPlayerConnect runOnPlayerDisconnect runOnSignal runOnSpawn
    runOnTick runOnUse seatSpawn sec sech sechr secr select selfDestruct selfDestructAll sendRemoteEvent
    sentCanCreate sentGetData sentGetDataDefaultValue sentGetDataDefaultValues sentGetDataDescription
    sentGetDataDescriptions sentGetDataType sentGetDataTypes sentGetWhitelisted sentIsEnabled sentIsWhitelist
    sentSpawn serverUUID setAlign setAlpha setAng setAngVelocity setAngVelocityInstant setAngle setAngles setArray
    setAttachment setBone setBuoyancy setClipboardText setCollision setCollisionGroup setCollisions setColor
    setColumn setComplex setConstant setDamage setDamageType setDamping setDiagonal setDrag setEffect setEgpobject
    setElement setEntIndex setEntity setEyeTarget setEyeTargetLocal setEyeTargetWorld setFidelity setFiltering
    setFlags setFlexScale setFlexWeight setFont setFunction setGtable setHitBox setInertia setLength setLocalAng
    setLocalPos setMagnitude setMass setMaterial setMaterialFromScreen setMaterialIndex setMatrix setMatrix2
    setMatrix4 setMovedata setName setNormal setNumber setOrder setOrderAbove setOrderBelow setOrigin
    setOverlayText setPhysicalMaterial setPitch setPlayerColor setPos setQuaternion setRadius setRanger
    setRenderFX setRenderMode setRoll setRow setScale setSize setSkin setStart setString setSubMaterial
    setSurfaceProp setTable setText setUsercmd setVector setVector2 setVector4 setVelocity setVelocityInstant
    setVertices setW setWeaponColor setWirelink setX setXyz setY setYaw setZ shift shiftAngle shiftBone
    shiftCollision shiftComplex shiftDamage shiftEffect shiftEgpobject shiftEntity shiftFunction shiftL
    shiftMatrix shiftMatrix2 shiftMatrix4 shiftMovedata shiftNumber shiftQuaternion shiftR shiftRanger shiftString
    shiftUsercmd shiftVector shiftVector2 shiftVector4 shiftWirelink shootPos sign signalClearOnRemove signalClk
    signalGetGroup signalGroup signalName signalSend signalSendDirect signalSendToPlayer signalSender
    signalSenderId signalSetGroup signalSetOnRemove sin sinh sinhr sinr slerp slider softQuota soundDSP
    soundDuration soundLevel soundPitch soundPlay soundPlaying soundPurge soundStop soundVolume spawnClk speed
    speedLimit sqrt startSolid steamFriends steamID steamID64 steamIDFrom64 steamIDTo64 stopAllTimers
    stopTrackingCollision stoptimer string sub sum surfaceArea swapColumns swapElements swapRows systime table tan
    tanh tanhr tanr team teamColor teamDeaths teamFrags teamMemberCount teamMembers teamName teamPlayers teamScore
    teams theirNewVelocity theirOldAngularVelocity theirOldVelocity theirSurfaceProps tickClk tickInterval
    tickRealInterval time timeConnected timeQuota timer timerAdjust timerExists timerGetCallback timerGetDelay
    timerGetReps timerPause timerRemove timerRepsLeft timerRestart timerResume timerSetDelay timerSetReps
    timerStop timerTimeLeft timerToggle toAngle toArray toByte toChar toDeg toLocal toLocalAng toLocalAxis
    toLocalPosAng toModelBone toNumber toRad toString toTable toUnicodeByte toUnicodeChar toUnit toWorld
    toWorldAng toWorldAxis toWorldPosAng totalCpuUsage trace trackCollision trackerParent transpose trim trimLeft
    trimRight trusts type typeids typeidsArray unicodeLength unlinkFrom unparent unset unshiftAngle unshiftArray
    unshiftBone unshiftCollision unshiftComplex unshiftDamage unshiftEffect unshiftEgpobject unshiftEntity
    unshiftFunction unshiftMatrix unshiftMatrix2 unshiftMatrix4 unshiftMovedata unshiftNumber unshiftQuaternion
    unshiftRanger unshiftString unshiftTable unshiftUsercmd unshiftVector unshiftVector2 unshiftVector4
    unshiftWirelink up upper use useClk userID usercmd values vec vec2 vec4 vector vector2 vector4 vehicle vel
    velAtPoint velL volume vonDecode vonDecodeTable vonEncode vonError w weld weldAng winch wirelink world wrap
    writeArray writeArraySimple writeCell writeString writeTable writeTableSimple writeUnicodeString x xyz y yaw z
  `,constants:`
    _COLLISION_GROUP_BREAKABLE_GLASS _COLLISION_GROUP_DEBRIS _COLLISION_GROUP_DEBRIS_TRIGGER
    _COLLISION_GROUP_DISSOLVING _COLLISION_GROUP_DOOR_BLOCKER _COLLISION_GROUP_INTERACTIVE
    _COLLISION_GROUP_INTERACTIVE_DEBRIS _COLLISION_GROUP_IN_VEHICLE _COLLISION_GROUP_NONE _COLLISION_GROUP_NPC
    _COLLISION_GROUP_NPC_ACTOR _COLLISION_GROUP_NPC_SCRIPTED _COLLISION_GROUP_PASSABLE_DOOR
    _COLLISION_GROUP_PLAYER _COLLISION_GROUP_PLAYER_MOVEMENT _COLLISION_GROUP_PROJECTILE _COLLISION_GROUP_PUSHAWAY
    _COLLISION_GROUP_VEHICLE _COLLISION_GROUP_VEHICLE_CLIP _COLLISION_GROUP_WEAPON _COLLISION_GROUP_WORLD
    _DEDICATED _E _ENTITY_DISSOLVE_CORE _ENTITY_DISSOLVE_ELECTRICAL _ENTITY_DISSOLVE_ELECTRICAL_LIGHT
    _ENTITY_DISSOLVE_NORMAL _FILE_404 _FILE_OK _FILE_TIMEOUT _FILE_TRANSFER_ERROR _FILE_UNKNOWN _GAMEMODE
    _HUD_PRINTCENTER _HUD_PRINTCONSOLE _HUD_PRINTNOTIFY _HUD_PRINTTALK _INF _MAP _MAXPLAYERS _NO_ENTITY _PHI _PI
    _RENDERFX_DISTORT _RENDERFX_FADE_FAST _RENDERFX_FADE_SLOW _RENDERFX_FLICKER_FAST _RENDERFX_FLICKER_SLOW
    _RENDERFX_HOLOGRAM _RENDERFX_NONE _RENDERFX_NO_DISSIPATION _RENDERFX_PULSE_FAST _RENDERFX_PULSE_FAST_WIDE
    _RENDERFX_PULSE_FAST_WIDER _RENDERFX_PULSE_SLOW _RENDERFX_PULSE_SLOW_WIDE _RENDERFX_SOLID_FAST
    _RENDERFX_SOLID_SLOW _RENDERFX_STROBE_FAST _RENDERFX_STROBE_FASTER _RENDERFX_STROBE_SLOW
    _RENDERMODE_ENVIROMENTAL _RENDERMODE_GLOW _RENDERMODE_NONE _RENDERMODE_NORMAL _RENDERMODE_TRANSADD
    _RENDERMODE_TRANSADDFRAMEBLEND _RENDERMODE_TRANSALPHA _RENDERMODE_TRANSALPHADD _RENDERMODE_TRANSCOLOR
    _RENDERMODE_TRANSTEXTURE _RENDERMODE_WORLDGLOW _SERVERUUID _SINGLEPLAYER _SOLID_BBOX _SOLID_BSP _SOLID_CUSTOM
    _SOLID_NONE _SOLID_OBB _SOLID_OBB_YAW _SOLID_VPHYSICS _TAU _TEXFILTER_ANISOTROPIC _TEXFILTER_LINEAR
    _TEXFILTER_NONE _TEXFILTER_POINT _TICKINTERVAL _VECTOR_ORIGIN _VECTOR_UP _WIREVERSION _WIREVERSION_STR
  `};function getNames(...e){let join=t=>new Set(e.flatMap(e=>e[t].trim().split(/\s+/)));return{types:join(`types`),functions:join(`functions`),constants:join(`constants`)}}var F=getNames(P,{types:`
    
  `,functions:`
    aimBone ammoCount attachmentAng attachmentPos attachments blastDamage canDamage canDrive canEditVariable
    canPhysgun canPickup canProperty canPunt canTool canUse clip1 clip1Size clip2 clip2Size customPropCanCreate
    customPropConvexesMax customPropHullSizeMax customPropIsEnabled customPropMinVertexDistance customPropSpawn
    customPropVerticesMax customPropsLeft customPropsMax customPropsSpawned extinguish frictionSnapshot
    getAmmoType getAmount getAttacker getBloodColor getBodygroup getBodygroupName getBodygroups getDamageType
    getEditData getEditProperty getEffects getFlexBounds getFlexCount getFlexID getFlexName getFlexScale
    getFlexWeight getFlexes getForce getGravity getGroundEntity getInflictor getMaterialType getMaterials
    getMaxAmount getModelBoneCount getModelBoneIndex getModelBoneName getModelBones getNoDraw getPosition
    getWeapon giveAmmo giveWeapon hasFlexes hasWeapon ignite isEditable isEffectActive isType keyvalues
    lookupAttachment npcAttack npcDisp npcFace npcGetTarget npcGiveWeapon npcGoRun npcGoWalk npcRelationship
    npcRelationshipByOwner npcSetTarget npcShoot npcStop primaryAmmoType removeAllAmmo removeAmmo removeTrails
    secondaryAmmoType selectWeapon setAmmo setBloodColor setBodygroup setClip1 setClip2 setEditProperty setTrails
    stress stripWeapon stripWeapons sunDirection takeDamage tool trailsCount trailsLeft trailsMax velGroundSpeed
    weapon weapons
  `,constants:`
    _BLOOD_COLOR_ANTLION _BLOOD_COLOR_ANTLION_WORKER _BLOOD_COLOR_GREEN _BLOOD_COLOR_MECH _BLOOD_COLOR_RED
    _BLOOD_COLOR_YELLOW _BLOOD_COLOR_ZOMBIE _BLOOD_DONT_BLEED _DMG_ACID _DMG_AIRBOAT _DMG_ALWAYSGIB _DMG_BLAST
    _DMG_BLAST_SURFACE _DMG_BUCKSHOT _DMG_BULLET _DMG_BURN _DMG_CLUB _DMG_CRUSH _DMG_DIRECT _DMG_DISSOLVE
    _DMG_DROWN _DMG_DROWNRECOVER _DMG_ENERGYBEAM _DMG_FALL _DMG_GENERIC _DMG_MISSILEDEFENSE _DMG_NERVEGAS
    _DMG_NEVERGIB _DMG_PARALYZE _DMG_PHYSGUN _DMG_PLASMA _DMG_POISON _DMG_PREVENT_PHYSICS_FORCE _DMG_RADIATION
    _DMG_REMOVENORAGDOLL _DMG_SHOCK _DMG_SLASH _DMG_SLOWBURN _DMG_SNIPER _DMG_SONIC _DMG_VEHICLE _EF_BONEMERGE
    _EF_BONEMERGE_FASTCULL _EF_BRIGHTLIGHT _EF_DIMLIGHT _EF_FOLLOWBONE _EF_ITEM_BLINK _EF_NODRAW _EF_NOFLASHLIGHT
    _EF_NOINTERP _EF_NORECEIVESHADOW _EF_NOSHADOW _EF_PARENT_ANIMATES
  `});getNames(P);var I=new Set([`if`,`elseif`,`else`,`while`,`for`,`foreach`,`switch`,`case`,`default`,`break`,`continue`,`return`,`local`,`let`,`const`,`try`,`catch`,`do`,`function`,`event`]),L={"@name":`FULL`,"@model":`FULL`,"@inputs":`VARS`,"@outputs":`VARS`,"@persist":`VARS`,"@trigger":`PARTIAL`,"@autoupdate":`PARTIAL`,"@strict":`PARTIAL`},R=new Set([`ifdef`,`ifndef`,`else`,`endif`,`error`,`warning`]),z=new Set([`all`,`none`]),B=[`number`,`string`,`array`,`table`,`vector`,`vector2`,`vector4`,`angle`,`entity`,`void`],V=new WeakMap,H=new Map,U=256;function span(e,t){return`<span class="tok-${e}">${l(t)}</span>`}function buildTypeSet(e){let t=new Set;if(e?.types instanceof Set||Array.isArray(e?.types))for(let n of e.types)t.add(String(n).toLowerCase());for(let{name:n}of e?.__e2?.getTypes()??[])t.add(n);for(let e=0;e<B.length;e++)t.add(B[e]);return t}function isFunctionTypePosition(e,t,n){if(n===`(`)return!1;let r=e.slice(0,t);return/:\s*$/.test(r)||/(^|[^a-zA-Z0-9_])function\s+$/.test(r)}function isFunctionDeclaration(e,t,n){return n===`(`&&/^\s*function\s+(?:[a-z][a-zA-Z0-9]*\s+)?(?:[a-z][a-zA-Z0-9]*\s*:\s*)?$/.test(e.slice(0,t))}function extractFuncName(e){if(typeof e!=`string`)return``;let t=e.split(`(`)[0].trim();return t.includes(`:`)?t.split(`:`).pop().trim():t}function addEntryToLookup(e,t,n){let r=extractFuncName(e);if(!r)return;t.add(r);let i=r.toLowerCase();n.has(i)||n.set(i,r)}function collectFromCollection(e,t,n,r=0){if(!(!e||r>3)){if(e instanceof Set)for(let r of e)typeof r==`string`?addEntryToLookup(r,t,n):r&&typeof r==`object`&&addEntryToLookup(r.name||r.signature||r.sig||r.id,t,n);else if(e instanceof Map)for(let[i,a]of e.entries())addEntryToLookup(i,t,n),a instanceof Map||a instanceof Set||a&&typeof a==`object`&&!a.fn?collectFromCollection(a,t,n,r+1):a&&typeof a==`object`&&addEntryToLookup(a.name||a.signature||a.sig,t,n);else if(Array.isArray(e))for(let r of e)typeof r==`string`?addEntryToLookup(r,t,n):r&&typeof r==`object`&&addEntryToLookup(r.name||r.signature||r.sig||r.id,t,n);else if(typeof e==`object`)for(let[i,a]of Object.entries(e))i.startsWith(`op:`)||(addEntryToLookup(i,t,n),a instanceof Map||a instanceof Set||a&&typeof a==`object`&&!a.fn?collectFromCollection(a,t,n,r+1):a&&typeof a==`object`&&addEntryToLookup(a.name||a.signature||a.sig,t,n))}}function collectUserFunctionsFromSource(e){let t=new Set,n=!1,r=!1;for(let i=0;i<e.length;i++){let a=e[i],o=0;if(n){let e=a.indexOf(`]#`);if(e===-1)continue;o=e+2,n=!1}else if(r){let e=!1;for(;o<a.length;)if(a[o]===`\\`&&o+1<a.length)o+=2;else{if(a[o]===`"`){o++,e=!0;break}o++}if(!e)continue;r=!1}let s=a.slice(o).trimStart();if(!s.startsWith(`@`)&&!s.startsWith(`#include`)){let e=s.match(/^function\s+(?:[a-zA-Z_][a-zA-Z0-9_]*\s+)?(?:[a-zA-Z_][a-zA-Z0-9_]*\s*:\s*)?([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/);e&&t.add(e[1]);let n=s.match(/^event\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/);n&&t.add(n[1])}for(;o<a.length;){let e=a[o];if(e===`#`){if(a.slice(o,o+2)===`#[`){let e=a.indexOf(`]#`,o+2);if(e===-1){n=!0;break}o=e+2;continue}break}if(e===`"`){o++;let e=!1;for(;o<a.length;)if(a[o]===`\\`&&o+1<a.length)o+=2;else{if(a[o]===`"`){o++,e=!0;break}o++}if(!e){r=!0;break}}else o++}}return t}function getCachedIncludeFuncs(e){if(typeof e!=`string`||!e)return new Set;let t=H.get(e);if(t)return t;if(t=collectUserFunctionsFromSource(e.replace(/\r\n?/g,`
`).split(`
`)),H.size>=U){let e=H.keys().next().value;H.delete(e)}return H.set(e,t),t}function buildConstantLookup(e){let t=new Set;if(!e)return t;if(e instanceof Set||Array.isArray(e))for(let n of e)t.add(String(n));else if(e instanceof Map)for(let n of e.keys())t.add(String(n));else if(typeof e==`object`)for(let n of Object.keys(e))t.add(n);return t}function getRegistryLookup(e){if(!e||typeof e!=`object`)return{types:buildTypeSet(null),constants:new Set,builtins:new Set,builtinsLower:new Map,registryUserFuncs:new Set};let t=V.get(e);if(!t){let n=new Set,r=new Map;collectFromCollection(e.functions,n,r);for(let t of Object.values(e.methods??{}))collectFromCollection(t,n,r);let i=new Set;collectFromCollection(e.userFunctions,i,new Map),t={types:buildTypeSet(e),constants:buildConstantLookup(e.constants),builtins:n,builtinsLower:r,registryUserFuncs:i},V.set(e,t)}return t}function highlightE2(e,t=F,n=null){let{types:r,constants:i,builtins:a,builtinsLower:o,registryUserFuncs:s}=getRegistryLookup(t),c=e.replace(/\r\n?/g,`
`).split(`
`),u=new Set(s);for(let e of collectUserFunctionsFromSource(c))u.add(e);let d=n?n instanceof Map?Array.from(n.values()):Array.isArray(n)?n:typeof n==`object`?Object.values(n):null:null;if(d)for(let e=0;e<d.length;e++){let t=d[e];if(typeof t==`string`&&t)for(let e of getCachedIncludeFuncs(t))u.add(e)}let f=!1,p=!1,m=[];for(let e=0;e<c.length;e++){let t=c[e],n=0,s=``,d=null;if(f){let e=t.indexOf(`]#`);if(e!==-1)s+=span(`comment`,t.slice(0,e+2)),n=e+2,f=!1;else{m.push(span(`comment`,t));continue}}else if(p){let e=!1;for(;n<t.length;)if(t[n]===`\\`&&n+1<t.length)n+=2;else{if(t[n]===`"`){n++,e=!0;break}n++}if(s+=span(`string`,t.slice(0,n)),!e){m.push(s);continue}p=!1}if(n===0&&t.startsWith(`@`)){let e=t.indexOf(` `),i=e===-1?t:t.slice(0,e),a=e===-1?``:t.slice(e),o=L[i];if(!o){m.push(span(`directive`,`@`)+span(`notfound`,t.slice(1)));continue}if(o===`FULL`){let e=t.indexOf(`#`);if(e!==-1){let n=t.slice(e);n.startsWith(`#[`)&&!n.includes(`]#`)&&(f=!0),m.push(span(`directive`,t.slice(0,e))+span(`comment`,n))}else m.push(span(`directive`,t));continue}if(s+=span(`directive`,i),o===`VARS`){let e=a.indexOf(`#`),t=e===-1?a:a.slice(0,e),n=e===-1?``:a.slice(e),i=t.split(/([,:[\]\s]+)/);for(let e of i)e&&(/^\s+$/.test(e)?s+=l(e):/^[,:[\]\s]+$/.test(e)?s+=span(`operator`,e):/^[A-Z][a-zA-Z0-9_]*$/.test(e)?s+=span(`variable`,e):r.has(e.toLowerCase())?s+=span(`typename`,e):s+=span(`notfound`,e));n&&(n.startsWith(`#[`)&&!n.includes(`]#`)&&(f=!0),s+=span(`comment`,n)),m.push(s);continue}d=o,t=a,n=0}if(n===0&&d===null){let e=t.match(/^(\s*event)(\s+)([a-zA-Z_][a-zA-Z0-9_]*)(.*)$/);e&&(s+=span(`keyword`,e[1]),s+=l(e[2]),s+=span(`eventname`,e[3]),t=e[4],n=0)}for(;n<t.length;){let e=t[n];if(/\s/.test(e)){let e=n+1;for(;e<t.length&&/\s/.test(t[e]);)e++;s+=l(t.slice(n,e)),n=e;continue}if(e===`#`){if(t.slice(n,n+2)===`#[`){let e=t.indexOf(`]#`,n+2);e===-1?(s+=span(`comment`,t.slice(n)),f=!0,n=t.length):(s+=span(`comment`,t.slice(n,e+2)),n=e+2);continue}let e=t.slice(n),r=e.match(/^(#include)\b(.*)$/),i=e.match(/^#([^ ]*)(.*)$/);r?s+=span(`keyword`,r[1])+span(`ppcommandargs`,r[2]):i&&R.has(i[1])?(s+=span(`ppcommand`,`#`+i[1]),i[2]&&(s+=span(`ppcommandargs`,i[2]))):s+=span(`comment`,e),n=t.length;continue}if(e===`"`){let e=n+1,r=!1;for(;e<t.length;)if(t[e]===`\\`&&e+1<t.length)e+=2;else{if(t[e]===`"`){e++,r=!0;break}e++}s+=span(`string`,t.slice(n,e)),r||(p=!0),n=e;continue}let c=t.slice(n).match(/^(0[xX][0-9a-fA-F]+|0[bB][01]+|\d+(?:\.\d+)?(?:e[+-]?\d+)?)/);if(c){s+=span(`number`,c[0]),n+=c[0].length;continue}let m=t.slice(n).match(/^[a-zA-Z_][a-zA-Z0-9_]*/);if(m){let e=m[0],c=e.toLowerCase(),l=t[n+e.length]||``;if(d===`PARTIAL`)z.has(e)?s+=span(`directive`,e):/^[A-Z]/.test(e)?s+=span(`variable`,e):r.has(c)?s+=span(`typename`,e):s+=span(`notfound`,e);else if(i.has(e))s+=span(`constant`,e);else if(/^_[A-Z][A-Z_0-9]*$/.test(e))s+=span(`notfound`,e);else if(e===`This`)s+=span(`typename`,e);else if(e===`_`||/^[A-Z]/.test(e))s+=span(`variable`,e);else if(e===`function`&&isFunctionTypePosition(t,n,l))s+=span(`typename`,e);else if(I.has(e))s+=span(`keyword`,e);else if(isFunctionDeclaration(t,n,l))s+=span(`userfunction`,e);else if(r.has(c)&&l!==`(`)s+=span(`typename`,e);else if(a.has(e))s+=span(`function`,e);else if(u.has(e))s+=span(`userfunction`,e);else{let t=o.get(c);if(t&&l===`(`)for(let n=0;n<e.length;n++){let r=t[n]===e[n]?`function`:`notfound`;s+=span(r,e[n])}else s+=span(`notfound`,e)}n+=e.length;continue}let h=t.slice(n).match(/^(\.\.\.|<<=|>>=|<<|>>|\*\*|->|\+\+|--|==|!=|<=|>=|&&|\|\||[+\-*/%]=?|[:?.,()[\]{}<>!~^&|])/);h?(s+=span(`operator`,h[0]),n+=h[0].length):(s+=span(`operator`,e),n++)}m.push(s)}return m.join(`
`)}function matchesSearch(e,t){let n=e.toLowerCase();return t.toLowerCase().split(/\s+/).every(e=>n.includes(e))}var W=8,G=new WeakMap,Popup=class{constructor(e,t=null){n(this,G,void 0),this.el=document.createElement(`div`),this.el.className=`popup ${e}`,this.el.hidden=!0,r(G,this,t),document.addEventListener(`pointerdown`,({target:e})=>{this.isOpen&&!this.el.contains(e)&&!t?.contains(e)&&this.close()},!0),document.addEventListener(`keydown`,e=>{this.isOpen&&e.key===`Escape`&&(e.preventDefault(),e.stopPropagation(),this.close())},!0),t?.setAttribute(`aria-expanded`,`false`)}get isOpen(){return!this.el.hidden}open({x:e,y:t}){this.el.hidden=!1;let{offsetWidth:n,offsetHeight:r,style:a}=this.el;a.left=`${Math.max(W,Math.min(window.innerWidth-n-W,e))}px`,a.top=`${Math.max(W,Math.min(window.innerHeight-r-W,t))}px`,i(G,this)?.setAttribute(`aria-expanded`,`true`)}openAtButton(){let{left:e,bottom:t}=i(G,this).getBoundingClientRect();this.open({x:e,y:t+W})}close(){this.el.hidden=!0,i(G,this)?.setAttribute(`aria-expanded`,`false`)}},clamp=(e,t)=>Math.max(0,Math.min(t,e));function followPointer(e,t,n){let r=e.currentTarget,move=({clientX:n,clientY:r})=>{t(clamp(n,window.innerWidth)-e.clientX,clamp(r,window.innerHeight)-e.clientY)},i=!1,letGo=({pointerId:t})=>{i||=t===e.pointerId};r.setPointerCapture(e.pointerId),r.addEventListener(`pointermove`,move),r.addEventListener(`pointerup`,letGo),r.addEventListener(`lostpointercapture`,()=>{r.removeEventListener(`pointermove`,move),r.removeEventListener(`pointerup`,letGo),n(i)},{once:!0})}var K=Object.freeze([15,80]),q=`(max-width: 960px)`,getShare=(e,t,[n,r]=K)=>Math.max(n,Math.min(r,Math.round(e/t*1e3)/10));function attachSidePane({el:e,settings:t,width:n,height:r}){let i=e.querySelector(`.pane-grip`),a=e.parentElement;t.watch(()=>{a.style.setProperty(`--side-width`,`${t.get(n)}%`),a.style.setProperty(`--side-height`,`${t.get(r)}%`)}),i.addEventListener(`pointerdown`,o=>{if(o.button!==0)return;o.preventDefault();let s=e.getBoundingClientRect(),c=a.getBoundingClientRect(),l=s.top>c.top+1;i.classList.add(`is-held`),followPointer(o,(e,i)=>{t.set(l?{[r]:getShare(s.height-i,c.height)}:{[n]:getShare(s.width-e,c.width)})},()=>i.classList.remove(`is-held`))})}function attachToolbarOverflow(e){let t=document.createElement(`button`);t.type=`button`,t.className=`toolbar-square toolbar-more`,t.setAttribute(`aria-label`,`More`),t.innerHTML=d(`more`);let{el:n,popup:r}=function createMenu(e){let t=new Popup(`toolbar-menu`,e),{el:n}=t;return e.onclick=()=>t.isOpen?t.close():t.openAtButton(),n.addEventListener(`click`,e=>{e.target.closest(`button, a`)&&t.close()}),{el:n,popup:t}}(t),i=e.querySelector(`[data-about]`),a=document.createElement(`button`);a.type=`button`,a.dataset.about=``,a.innerHTML=`${d(`help`)}<span class="toolbar-label">About this page</span>`,n.append(a),e.append(t),e.after(n);let o=[...e.querySelectorAll(`[data-overflow]`)],s=[...o].sort((e,t)=>e.dataset.overflow-t.dataset.overflow),c=new Map(o.map(e=>[e,document.createComment(`in the menu`)])),update=()=>{for(let e of c.values())e.isConnected&&e.replaceWith(getItem(e));a.hidden=!i||i.getClientRects().length>0,t.hidden=a.hidden;let l=new Set;for(let n of s){if(e.scrollWidth<=e.clientWidth)break;t.hidden=!1,n.replaceWith(c.get(n)),l.add(n)}n.prepend(...o.filter(e=>l.has(e))),t.hidden&&r.close()},getItem=e=>o.find(t=>c.get(t)===e);return new ResizeObserver(update).observe(e),update}var drawSwitch=({id:e,title:t,key:n,note:r})=>`
  <button type="button" role="menuitemcheckbox" data-switch="${e}">
    <span>${t}${r?`<small>${r}</small>`:``}</span>${n?`<kbd>${n}</kbd>`:``}<i></i>
  </button>`,drawTextSizes=(e,t)=>`
  <div class="view-menu-row">
    <span>${t}</span>
    <div class="segments" role="group" aria-label="${t}">
      ${Object.entries(s).map(([t,n])=>`<button type="button" data-text="${e}" data-size="${t}">${n}</button>`).join(``)}
    </div>
  </div>`;function createViewMenu({button:e,switches:t,texts:n,settings:r,head:i=``,isOn=e=>r.get(e),onToggle=e=>r.toggle(e)}){let a=new Popup(`view-menu`,e),{el:o}=a;o.innerHTML=`${i}
    ${t.map(e=>e?drawSwitch(e):`<hr />`).join(``)}
    <hr />
    ${Object.entries(n).map(([e,t])=>drawTextSizes(e,t)).join(``)}`;let update=()=>{for(let e of o.querySelectorAll(`[data-switch]`))e.setAttribute(`aria-checked`,String(isOn(e.dataset.switch)));for(let e of o.querySelectorAll(`[data-text]`))e.setAttribute(`aria-pressed`,String(r.get(e.dataset.text)===e.dataset.size))};return r.watch(update),o.addEventListener(`click`,e=>{let{switch:t,text:n,size:i}=e.target.closest(`button`)?.dataset??{};t&&onToggle(t),n&&r.set({[n]:i})}),e.onclick=()=>a.isOpen?a.close():a.openAtButton(),{el:o,update}}export{toPlainText as A,guardLinks as C,showMessage as D,askText as E,x as O,showNews as S,askConfirm as T,E as _,attachSidePane as a,getUnseenNews as b,matchesSearch as c,L as d,I as f,createTopLayer as g,attachHints as h,K as i,parseMarkup as k,highlightE2 as l,removeLoadNote as m,attachToolbarOverflow as n,followPointer as o,R as p,q as r,Popup as s,createViewMenu as t,span as u,attachAbout as v,showMarkup as w,loadNews as x,drawLink as y};