// js/ui/editor/expression2/e2_names.js
// The types, functions and constants of E2, for the highlighter where there is no registry of E2.
// Made by scripts/build_e2_names.mjs.

const HERE = {
  types: `
    angle array bone collision complex damage effect egpobject entity function gtable matrix matrix2 matrix4
    movedata normal number quaternion ranger string table usercmd vector vector2 vector4 void wirelink
  `,
  functions: `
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
  `,
  constants: `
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
  `
};

const ONLY_IN_GAME = {
  types: `
    
  `,
  functions: `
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
  `,
  constants: `
    _BLOOD_COLOR_ANTLION _BLOOD_COLOR_ANTLION_WORKER _BLOOD_COLOR_GREEN _BLOOD_COLOR_MECH _BLOOD_COLOR_RED
    _BLOOD_COLOR_YELLOW _BLOOD_COLOR_ZOMBIE _BLOOD_DONT_BLEED _DMG_ACID _DMG_AIRBOAT _DMG_ALWAYSGIB _DMG_BLAST
    _DMG_BLAST_SURFACE _DMG_BUCKSHOT _DMG_BULLET _DMG_BURN _DMG_CLUB _DMG_CRUSH _DMG_DIRECT _DMG_DISSOLVE
    _DMG_DROWN _DMG_DROWNRECOVER _DMG_ENERGYBEAM _DMG_FALL _DMG_GENERIC _DMG_MISSILEDEFENSE _DMG_NERVEGAS
    _DMG_NEVERGIB _DMG_PARALYZE _DMG_PHYSGUN _DMG_PLASMA _DMG_POISON _DMG_PREVENT_PHYSICS_FORCE _DMG_RADIATION
    _DMG_REMOVENORAGDOLL _DMG_SHOCK _DMG_SLASH _DMG_SLOWBURN _DMG_SNIPER _DMG_SONIC _DMG_VEHICLE _EF_BONEMERGE
    _EF_BONEMERGE_FASTCULL _EF_BRIGHTLIGHT _EF_DIMLIGHT _EF_FOLLOWBONE _EF_ITEM_BLINK _EF_NODRAW _EF_NOFLASHLIGHT
    _EF_NOINTERP _EF_NORECEIVESHADOW _EF_NOSHADOW _EF_PARENT_ANIMATES
  `
};

function getNames(...parts) {
  const join = (kind) => new Set(parts.flatMap((part) => part[kind].trim().split(/\s+/)));
  return { types: join("types"), functions: join("functions"), constants: join("constants") };
}

/** All of Wiremod, with every extension. */
export const E2_NAMES = getNames(HERE, ONLY_IN_GAME);

/** Only what this project has: code without red names can run here. */
export const E2JS_NAMES = getNames(HERE);
