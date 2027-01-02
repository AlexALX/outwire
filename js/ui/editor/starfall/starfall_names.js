// js/ui/editor/starfall/starfall_names.js
// What exists in Starfall on both sides, for the colors of its code. Made by scripts/build_starfall_names.mjs out of the docs of StarfallEx.

const split = (text) => text.split(/\s+/).filter(Boolean);

/** @param {{ functions: string, constants: string }} names @returns {Map<string, "function"|"constant">} */
const readMembers = ({ functions, constants }) => new Map([
  ...split(functions).map((name) => [name, "function"]), ...split(constants).map((name) => [name, "constant"])
]);

/** In the lines "--@...". */
export const DIRECTIVES = new Set(split(`
  author client clientmain include includedata includedir model name owneronly precachemodel server shared
  superuser
`));

/** Methods of all types. */
export const METHODS = new Set(split(`
  __add __concat __div __eq __index __mul __newindex __pow __sub __tostring __unm add addAngleVelocity
  addCollisionListener addContactCallback addDeathCallback addEffects addEntityRelationship addGameFlags
  addHidingSpot addIgniteCallback addInjuredCallback addLandCallback addLeaveGroundCallback addNavChangeCallback
  addRagdollCreationCallback addReachCallback addRelationship addToClosedList addToOpenList addVelocity
  applyAngForce applyDamage applyForceCenter applyForceOffset applyTorque attackMelee attackRange breakEnt byte
  calculateForceOffset calculateVelocityOffset canDraw char checkExitPoint clearGameFlags clearPVSPoints
  clearSearchLists clip1 clip2 clone close comma computeAdjacentConnectionHeightChange computeDirection
  computeGroundHeightChange conjugate connect connectTo contains cross destroy disablePhysgun disconnect div
  doNotDuplicate dot downloadTexture draw dropWeapon dump ejectDriver emitSound enableDrag enableGravity
  enableMotion enableSphere endOfFile endsWith entIndex entOwner enterVehicle entity equipSuit escapeMarkup
  exitVehicle exp explode extinguish faceTowards find flush format formattedTime fromColor get3DCone
  get3DEnabled getAABB getAcceleration getActiveWeapon getActivity getAdjacentAreas getAdjacentAreasAtSide
  getAdjacentCount getAdjacentCountAtSide getAimVector getAllConstrained getAmmoCount getAngle getAngleEx
  getAngleVelocity getAngleVelocityAngle getAngles getAnimationProgress getAnimationTime getApproachPos getArmor
  getAttachment getAttachmentParent getAttachments getAttributes getAverageBitRate getAvoidAllowed getAxisAngle
  getBasis getBitsPerSample getBodygroup getBodygroupCount getBodygroupName getBodygroups getBoneCount
  getBoneMatrix getBoneName getBoneParent getBonePosition getBoundingRadius getBrightness getBrushPlane
  getBrushPlaneCount getBrushSurfaces getBufferedTime getButtons getCameraDistance getCenter getChildBones
  getChildren getChipAuthor getChipName getClass getClimbAllowed getClipping getClosestPointOnArea
  getCollisionBounds getCollisionGroup getColor getColor4Part getCommandNumber getComponentName getConjugate
  getConstantAttenuation getCorner getCostSoFar getCreationID getCreationTime getCrouchedWalkSpeed getDSP
  getDTAngle getDTBool getDTEntity getDTFloat getDTInt getDTString getDTVector getDamping getDeathDropHeight
  getDeathRagdoll getDeaths getDeceleration getDistance getDistanceSqr getDriver getDuckSpeed getEffectModel
  getElasticity getEnableShadows getEnemy getEntity getEntityInUse getErroredPlayers getEulerAngle getExp
  getExposedSpots getExtensionFromFilename getExtentInfo getEyeAngles getEyePos getEyeTrace getFFT getFOV
  getFade getFadeMultiplier getFarZ getField getFileFromFilename getFileName getFlags getFlexBounds
  getFlexByName getFlexName getFlexScale getFlexWeight getFlexes getFloat getForward getForwardSpeed getFrags
  getFriction getFrictionSnapshot getFriendStatus getGotoPos getGravity getGroundEntity getGroundMotionVector
  getHLSpeed getHealth getHeight getHidingSpots getHitBoxBone getHitBoxBounds getHitBoxCount getHitBoxHitGroup
  getHitBoxSet getHitBoxSetCount getHoldType getHorizontalFOV getHull getHullDuck getID getIdleAct getImpulse
  getIncomingConnections getIncomingConnectionsAtSide getInertia getInt getInternalVariable getInverse
  getInverseTR getJumpGapsAllowed getJumpHeight getJumpPower getKeyValues getLadderClimbSpeed getLength
  getLength2D getLength2DSqr getLengthSqr getLevels getLightWorld getLinearAttentuation getLinkedComponents
  getLocalAngles getLocalPos getLocalVelocity getLog getManipulateBoneAngles getManipulateBoneJiggle
  getManipulateBonePosition getManipulateBoneScale getMass getMassCenter getMassCenterW getMaterial getMaterials
  getMatrix getMaxArmor getMaxClientSpeed getMaxHealth getMaxSpeed getMaxYawRate getMesh getMeshConvexes getMod
  getModel getModelBounds getModelContents getModelRadius getModelRenderBounds getModelScale getMouseWheel
  getMouseX getMouseY getMoveSpeed getMoveType getNWVar getNWVarTable getName getNearZ getNearestPoint
  getNetworkVars getNextPrimaryFire getNextSecondaryFire getNoCull getNoDraw getNorm getNormSqr getNormalized
  getNumActiveParticles getOldButtons getOrigin getOrthographic getOwner getPacketLoss getPan getParent
  getParentHow getParticlesLeft getPassenger getPathFromFilename getPersistent getPhysMaterial getPhysicsObject
  getPhysicsObjectCount getPhysicsObjectNum getPing getPitch getPlace getPlayerColor getPos getPose getPoseCount
  getPoseIndex getPoseName getPoseRange getPrimaryAmmoType getPrintName getQuadraticAttentuation getQuaternion
  getQuaternionFromAxis getQuaternionFromRotation getQuotaAverage getQuotaMax getQuotaUsed
  getRandomAdjacentAreaAtSide getRandomPoint getRelationship getRenderBounds getRenderFX getRenderGroup
  getRenderMode getRight getRoll getRotated getRotatedAABB getRotatedAroundAxis getRotationAngle getRotationAxis
  getRotationVector getRunAct getRunSpeed getSamplingRate getSaveTable getScale getSecondaryAmmoType getSequence
  getSequenceCount getSequenceInfo getSequenceList getSequenceName getShader getShadowDepthBias getShadowFilter
  getShadowSlopeScaleDepthBias getShootPos getSideSpeed getSize getSizeX getSizeY getSkin getSkinCount
  getSlowWalkSpeed getSolid getSolidFlags getSoundLevel getSpeed getState getSteamID getSteamID64 getStepHeight
  getStepSize getStress getString getSubMaterial getSuitPower getSuppressEngineLighting getSurfaceArea getTable
  getTagsHTTP getTagsID3 getTagsMP4 getTagsMeta getTagsOGG getTagsVendor getTagsWMA getTargetEntity getTeam
  getTeamName getTexture getTextureFrame getThirdPersonMode getTickCount getTime getTimeConnected
  getTimeoutSeconds getToolMode getTotalCost getTranslation getUnDuckSpeed getUnFreezable getUp getUpSpeed
  getUserGroup getUserID getVar getVector getVectorLinear getVehicle getVehicleViewPosition getVelocity
  getVelocityAtPoint getVerticalFOV getVertices getViewEntity getViewModel getViewPunchAngles getVisibleAreas
  getVolume getWalkSpeed getWaterLevel getWeapon getWeaponColor getWeapons getWidth getWiredTo getWiredToName
  getWirelink getWorldModel getZ giveWeapon gmatch goRun goWalk gsub hasAttributes hasFlexManipulations
  hasGameFlags hasGodMode hasInstance hsvToRGB ignite inVehicle inputType inputValue inputs inverse invert
  invertTR is2D is3D isAdmin isAlive isAreaTraversable isAsleep isBlockStreamed isBlocked isBot
  isCarriedByLocalPlayer isClosed isCompletelyVisible isConnected isConnectedAtSide isConstraint isCoplanar
  isCrouching isDormant isDragEnabled isEffectActive isEqualTol isFinished isFlashlightOn isFlat isForced
  isFrozen isGravityEnabled isHUDActive isIdentity isInWorld isLagCompensated isLooping isMoveable isMuted isNPC
  isNextBot isNoDraw isNoclipped isOnFire isOnGround isOnline isOpen isOpenListEmpty isOverlapping
  isOverlappingArea isPartiallyVisible isPaused isPlayer isPlayerHolding isPlaying isPlayingAnimation
  isPlayingTaunt isPotentiallyVisible isRotationMatrix isRoughlySquare isSequenceFinished isSky isSolid
  isSpeaking isSprinting isStalled isStopped isSuitEquipped isSuperAdmin isTimingOut isTyping isUnderwater
  isUserGroup isValid isValidPhys isVehicle isVisible isWalking isWater isWeapon isWeaponVisible isWeldedTo
  isWired isZero javascriptSafe jump jumpAcrossGap keyDown keyDownLast keyPressed keyReleased kill killDriver
  lastHitGroup lastShootTime left len linkComponent localToWorld localToWorldAngles localToWorldVector lock log
  lookupAttachment lookupBodygroup lookupBone lookupSequence lower manipulateBoneAngles manipulateBoneJiggle
  manipulateBonePosition manipulateBoneScale mapCreationID match maxClip1 maxClip2 mod mul niceSize niceTime
  normalize normalizePath obbCenter obbCenterW obbMaxs obbMins obbSize outputType outputs pack patternSafe pause
  placeOnGround play playGesture playSequence popOpenList ragdollOnDeath read readBool readByte readDouble
  readEntity readFloat readInt16 readInt32 readInt8 readLine readLong readShort readString readUInt16 readUInt32
  readUInt64 readUInt8 readULong readUShort readUntil recompute remove removeApproachPos removeCollisionListener
  removeContactCallback removeDeathCallback removeEffects removeFromClosedList removeGotoPos
  removeIgniteCallback removeInjuredCallback removeInternalConstraint removeLandCallback
  removeLeaveGroundCallback removeNavChangeCallback removeRagdollCreationCallback removeReachCallback removeSuit
  removeTrails rep replace resetAnimation resetGesture restart reverse rgbToHSV right rotate rotateAroundAxis
  round say scale scaleTranslation seek sequenceDuration set set3DCone setA setAcceleration setAirResistance
  setAmmo setAngleDragCoefficient setAngleVelocity setAngleVelocityInstantaneous setAngles setAnimation
  setAnimationActivity setAnimationAutoAdvance setAnimationBounce setAnimationLoop setAnimationProgress
  setAnimationRange setAnimationRate setAnimationTime setApproachPos setArmor setAttributes setAvoidAllowed
  setAxisAngle setB setBBox setBodygroup setBoneMatrix setBounce setBrightness setBuoyancyRatio
  setCameraDistance setChar setClimbAllowed setClip setCollide setCollisionGroup setColor setColor4Part
  setComponentLocksControls setComponentName setConstantAttenuation setContents setControlPoint
  setControlPointEntity setControlPointParent setCorner setCostSoFar setCrouchedWalkSpeed setCullMode
  setCustomPropForces setCustomPropShadowForce setDSP setDamageListener setDamping setDeathDropHeight setDecay
  setDeceleration setDieTime setDirection setDragCoefficient setDrawShadow setDuckSpeed setElasticity
  setEnableShadows setEndian setEnemy setEyeAngles setEyeTarget setFOV setFade setFarZ setField setFilterMag
  setFilterMin setFlexScale setFlexWeight setFloat setForward setForwardVector setFriction setFrozen setG
  setGestureWeight setGotoPos setGravity setHealth setHorizontalFOV setI setIK setIdentity setIdleAct setInertia
  setInnerAngle setInt setJ setJumpGapsAllowed setJumpHeight setJumpPower setK setLOD setLadderClimbSpeed
  setLagCompensated setLightWorld setLighting setLightingOriginEntity setLinearAttenuation setLocalAngles
  setLocalAngularVelocity setLocalPos setLocalVelocity setLooping setMass setMaterial setMatrix setMaxArmor
  setMaxHealth setMaxSpeed setMaxYawRate setMesh setMeshMaterial setMinLight setModel setModelScale setMoveSpeed
  setMoveType setNearClip setNearZ setNoCull setNoDraw setNoModel setNoWorld setNocollideAll setOrthographic
  setOuterAngle setP setPVSPoint setPan setParent setParticleCullRadius setPersistent setPhysMaterial
  setPhysicsUpdateListener setPitch setPlace setPlayerColor setPos setPose setPreventTransmit
  setQuadraticAttenuation setR setRagdollPos setRenderBounds setRenderFX setRenderGroup setRenderMatrix
  setRenderMode setRight setRightVector setRoll setRollDelta setRunAct setRunSpeed setScale setShadowDepthBias
  setShadowFilter setShadowSlopeScaleDepthBias setSheetColor setSize setSkin setSlowWalkSpeed setSolid
  setSortOrigin setSoundLevel setStepHeight setStepSize setString setStyle setSubMaterial setSuitPower
  setTargetEntity setTexture setTextureFrame setTextureRenderTarget setTextureURL setThirdPersonMode setTime
  setTotalCost setTrails setTranslation setTriggerListener setUnDuckSpeed setUnFreezable setUnbreakable
  setUndefined setUnpacked setUp setUpVector setVector setVelocity setVelocityInstantaneous setVelocityScale
  setVerticalFOV setViewEntity setVolume setWalkSpeed setWeaponColor setX setY setZ setZero setupBoneMatrices
  setupBones shouldDrawLocalPlayer size skip sleep split startActivity startEmission startsWith stop
  stopEmission stopSound stripAmmo stripDriver stripExtension stripWeapon stripWeapons sub
  suppressEngineLighting tell testPVS toColor toHex toHologram toHoursMinutesSeconds
  toHoursMinutesSecondsMilliseconds toMinutesSeconds toMinutesSecondsMilliseconds toScreen toTable translate
  translateBoneToPhysBone translatePhysBoneToBone trim trimLeft trimRight unlock unpack update updateOnOpenList
  upper use useEnable utf8char utf8codepoint utf8codes utf8force utf8len utf8offset vdiv vmul voiceVolume wake
  withinAABox worldSpaceAABB worldToLocal worldToLocalAngles worldToLocalVector write writeBool writeByte
  writeDouble writeEntity writeFloat writeInt16 writeInt32 writeInt8 writeLong writeShort writeString
  writeUInt16 writeUInt32 writeUInt64 writeUInt8 writeULong writeUShort
`));

/** What needs no library. */
export const ENVIRONMENT = readMembers({ functions: `
  Angle Color Matrix Quaternion Vector Vector2 WebSocket assert chip class concmd concmdLeft concmdRate
  cpuAverage cpuMax cpuTotalAverage cpuTotalUsed cpuUsed crc dodir dofile enableHud entity error eyeAngles
  eyePos eyeVector getLibraries getMethods getScript getScripts getUserdata getmetatable hasPermission ipairs
  isFirstTimePredicted isValid isbool isfunction isnumber isstring istable loadstring localToWorld next owner
  pairs pcall permissionRequestSatisfied player print printConsole printHud printMessage printRate printSizeLeft
  printTable ramAverage ramMax ramUsed rawget rawset require requiredir restart select sendPermissionRequest
  setAuthor setClipboardText setName setSoftQuota setUserdata setmetatable setupPermissionRequest shareScripts
  sortedPairs superuser throw tonumber tostring try type unpack version worldToLocal xpcall
`, constants: "CLIENT OWNER SERVER" });

/** Libraries and tables with constants. */
export const LIBRARIES = new Map(Object.entries({
  BLEND: { functions: "", constants: `
    DST_ALPHA DST_COLOR ONE ONE_MINUS_DST_ALPHA ONE_MINUS_DST_COLOR ONE_MINUS_SRC_ALPHA ONE_MINUS_SRC_COLOR
    SRC_ALPHA SRC_ALPHA_SATURATE SRC_COLOR ZERO
  ` },
  BLENDFUNC: { functions: "", constants: "ADD MAX MIN REVERSE_SUBTRACT SUBTRACT" },
  BOX: { functions: "", constants: "BACK BOTTOM FRONT LEFT RIGHT TOP" },
  COLLISION_GROUP: { functions: "", constants: `
    BREAKABLE_GLASS DEBRIS DEBRIS_TRIGGER DISSOLVING DOOR_BLOCKER INTERACTIVE INTERACTIVE_DEBRIS IN_VEHICLE NONE
    NPC NPC_ACTOR NPC_SCRIPTED PASSABLE_DOOR PLAYER PLAYER_MOVEMENT PROJECTILE PUSHAWAY VEHICLE VEHICLE_CLIP
    WEAPON WORLD
  ` },
  CONTENTS: { functions: "", constants: `
    AREAPORTAL AUX BLOCKLOS CURRENT_0 CURRENT_180 CURRENT_270 CURRENT_90 CURRENT_DOWN CURRENT_UP DEBRIS DETAIL
    EMPTY GRATE HITBOX IGNORE_NODRAW_OPAQUE LADDER MONSTER MONSTERCLIP MOVEABLE OPAQUE ORIGIN PLAYERCLIP SLIME
    SOLID TEAM1 TEAM2 TEAM3 TEAM4 TESTFOGVOLUME TRANSLUCENT WATER WINDOW
  ` },
  DAMAGE: { functions: "", constants: `
    ACID AIRBOAT ALWAYSGIB BLAST BLASTSURFACE BUCKSHOT BULLET BURN CLUB CRUSH DIRECT DISSOLVE DROWN DROWNRECOVER
    ENERGYBEAM FALL GENERIC MISSILEDEFENSE NERVEGAS NEVERGIB PARALYZE PHYSGUN PLASMA POISON PREVENTPHYSICSFORCE
    RADIATION REMOVENORAGDOLL SHOCK SLASH SLOWBURN SNIPER SONIC VEHICLE
  ` },
  EF: { functions: "", constants: `
    BONEMERGE BONEMERGE_FASTCULL BRIGHTLIGHT DIMLIGHT FOLLOWBONE ITEM_BLINK NODRAW NOINTERP NORECEIVESHADOW
    NOSHADOW PARENT_ANIMATES
  ` },
  FSASYNC: { functions: "", constants: `
    ERR_ALIGNMENT ERR_FAILURE ERR_FILEOPEN ERR_NOMEMORY ERR_NOT_MINE ERR_READING ERR_RETRY_LATER ERR_UNKNOWNID OK
    STATUS_ABORTED STATUS_INPROGRESS STATUS_PENDING STATUS_UNSERVICED
  ` },
  FSOLID: { functions: "", constants: `
    CUSTOMBOXTEST CUSTOMRAYTEST FORCE_WORLD_ALIGNED NOT_SOLID NOT_STANDABLE ROOT_PARENT_ALIGNED TRIGGER
    TRIGGER_TOUCH_DEBRIS USE_TRIGGER_BOUNDS VOLUME_CONTENTS
  ` },
  FVPHYSICS: { functions: "", constants: `
    CONSTRAINT_STATIC DMG_DISSOLVE DMG_SLICE HEAVY_OBJECT MULTIOBJECT_ENTITY NO_IMPACT_DMG NO_NPC_IMPACT_DMG
    NO_PLAYER_PICKUP NO_SELF_COLLISIONS PART_OF_RAGDOLL PENETRATING PLAYER_HELD WAS_THROWN
  ` },
  GESTURE_SLOT: { functions: "", constants: "ATTACK_AND_RELOAD CUSTOM FLINCH GRENADE JUMP SWIM VCD" },
  GMOD_CHANNEL: { functions: "", constants: "PAUSED PLAYING STALLED STOPPED" },
  HITGROUP: { functions: "", constants: "CHEST GEAR GENERIC HEAD LEFTARM LEFTLEG RIGHTARM RIGHTLEG STOMACH" },
  IN_KEY: { functions: "", constants: `
    ALT1 ALT2 ATTACK ATTACK2 ATTACK3 BACK BULLRUSH CANCEL DUCK FORWARD GRENADE1 GRENADE2 JUMP LEFT MOVELEFT
    MOVERIGHT RELOAD RIGHT RUN SCORE SPEED USE WALK WEAPON1 WEAPON2 ZOOM
  ` },
  KEY: { functions: "", constants: `
    0 1 2 3 4 5 6 7 8 9 A ALT APOSTROPHE APP B BACKQUOTE BACKSLASH BACKSPACE BREAK C CAPSLOCK CAPSLOCKTOGGLE COMMA
    COUNT CTRL D DEL DELETE DOWN DOWNARROW E END ENTER EQUAL ESCAPE F F1 F10 F11 F12 F2 F3 F4 F5 F6 F7 F8 F9 FIRST
    G H HOME I INS INSERT J K KEY0 KEY1 KEY2 KEY3 KEY4 KEY5 KEY6 KEY7 KEY8 KEY9 KP_5 KP_DEL KP_DOWNARROW KP_END
    KP_ENTER KP_HOME KP_INS KP_LEFTARROW KP_MINUS KP_MULTIPLY KP_PGDN KP_PGUP KP_PLUS KP_RIGHTARROW KP_SLASH
    KP_UPARROW L LALT LAST LBRACKET LCONTROL LEFT LEFTARROW LSHIFT LWIN M MINUS N NONE NUMLOCK NUMLOCKTOGGLE O P
    PAD_0 PAD_1 PAD_2 PAD_3 PAD_4 PAD_5 PAD_6 PAD_7 PAD_8 PAD_9 PAD_DECIMAL PAD_DIVIDE PAD_ENTER PAD_MINUS
    PAD_MULTIPLY PAD_PLUS PAGEDOWN PAGEUP PAUSE PERIOD PGDN PGUP Q R RALT RBRACKET RCONTROL RCTRL RIGHT RIGHTARROW
    RSHIFT RWIN S SCROLLLOCK SCROLLLOCKTOGGLE SEMICOLON SHIFT SLASH SPACE T TAB U UP UPARROW V W X Y Z
  ` },
  MASK: { functions: "", constants: `
    ALL BLOCKLOS BLOCKLOS_AND_NPCS CURRENT DEADSOLID NPCSOLID NPCSOLID_BRUSHONLY NPCWORLDSTATIC OPAQUE
    OPAQUE_AND_NPCS PLAYERSOLID PLAYERSOLID_BRUSHONLY SHOT SHOT_HULL SHOT_PORTAL SOLID SOLID_BRUSHONLY
    SPLITAREAPORTAL VISIBLE VISIBLE_AND_NPCS WATER
  ` },
  MAT: { functions: "", constants: `
    ALIENFLESH ANTLION BLOODYFLESH CLIP COMPUTER CONCRETE DEFAULT DIRT EGGSHELL FLESH FOLIAGE GLASS GRASS GRATE
    METAL PLASTIC SAND SLOSH SNOW TILE VENT WARPSHIELD WOOD
  ` },
  MATERIAL: { functions: "", constants: "LINES LINE_LOOP LINE_STRIP POINTS POLYGON QUADS TRIANGLES TRIANGLE_STRIP" },
  MATERIAL_FOG: { functions: "", constants: "LINEAR LINEAR_BELOW_FOG_Z NONE" },
  MOUSE: { functions: "", constants: `
    4 5 COUNT FIRST LAST LEFT MIDDLE MOUSE1 MOUSE2 MOUSE3 MOUSE4 MOUSE5 MWHEELDOWN MWHEELUP RIGHT WHEEL_DOWN
    WHEEL_UP
  ` },
  MOVETYPE: { functions: "", constants: "CUSTOM FLY FLYGRAVITY ISOMETRIC LADDER NOCLIP NONE OBSERVER PUSH STEP VPHYSICS WALK" },
  NOTIFY: { functions: "", constants: "CLEANUP ERROR GENERIC HINT UNDO" },
  PATTACH: { functions: "", constants: "ABSORIGIN ABSORIGIN_FOLLOW CUSTOMORIGIN POINT POINT_FOLLOW WORLDORIGIN" },
  RENDERFX: { functions: "", constants: `
    CLAMPMINSCALE DISTORT EXPLODE FADEFAST FADESLOW FLICKERFAST FLICKERSLOW GLOWSHELL HOLOGRAM NODISSIPATION NONE
    PULSEFAST PULSEFASTWIDE PULSEFASTWIDER PULSESLOW PULSESLOWWIDE RAGDOLL RAIN SNOW SOLIDFAST SOLIDSLOW SPOTLIGHT
    STROBEFAST STROBEFASTER STROBESLOW
  ` },
  RENDERGROUP: { functions: "", constants: "BOTH OPAQUE OPAQUE_BRUSH OPAQUE_HUGE OTHER STATIC STATIC_HUGE TRANSLUCENT VIEWMODEL VIEWMODEL_TRANSLUCENT" },
  RENDERMODE: { functions: "", constants: `
    ENVIROMENTAL GLOW NONE NORMAL TRANSADD TRANSADDFRAMEBLEND TRANSALPHA TRANSALPHADD TRANSCOLOR TRANSTEXTURE
    WORLDGLOW
  ` },
  SIM: { functions: "", constants: "GLOBAL_ACCELERATION GLOBAL_FORCE LOCAL_ACCELERATION LOCAL_FORCE NOTHING" },
  SOLID: { functions: "", constants: "BBOX BSP CUSTOM NONE OBB OBB_YAW VPHYSICS" },
  STENCIL: { functions: "", constants: `
    ALWAYS DECR DECRSAT EQUAL GREATER GREATEREQUAL INCR INCRSAT INVERT KEEP LESS LESSEQUAL NEVER NOTEQUAL REPLACE
    ZERO
  ` },
  TEXFILTER: { functions: "", constants: "ANISOTROPIC LINEAR NONE POINT" },
  TEXT_ALIGN: { functions: "", constants: "BOTTOM CENTER LEFT RIGHT TOP" },
  UNIT: { functions: "", constants: `
    FEET GMOD_LENGTH GMOD_MASS GMOD_TIME GRAM HOUR INCH KILOGRAM MACH METER MILE MINUTE NAUTICAL_MILE OUNCE POUND
    SECOND TON YARD
  ` },
  bass: { functions: "loadFile loadURL soundsLeft", constants: "" },
  bit: { functions: `
    arshift band bnot bor bswap bxor compress decompress lshift md5 rol ror rshift sha1 sha256 stringToTable
    stringstream tableToString tobit tohex
  `, constants: "" },
  constraint: { functions: `
    axis ballsocket ballsocketadv breakAll breakType constraintsLeft elastic getTable keepupright nocollide
    removeAll rope setConstraintClean setElasticConstant setElasticDamping setElasticLength slider weld
  `, constants: "" },
  convar: { functions: "exists getBool getDefault getFlags getFloat getInt getMax getMin getString getUserInfo hasFlag", constants: "" },
  coroutine: { functions: "create resume running status wait wrap yield", constants: "" },
  darkrp: { functions: `
    canAfford canGiveMoney canKeysLock canKeysUnlock canMakeMoneyRequest closeF1Menu closeF4Menu doorIndex
    doorIndexToEnt formatMoney getAvailableVehicles getCategories getCustomShipments getDarkRPVar getDoorOwner
    getFoodItems getJobTable getKeysTitle getLaws getMoney getMoneyAmount getPocketItems getShipmentContents
    getShipmentContentsIndex getShipmentCount getWantedReason giveMoney hasDarkRPPrivilege isArrested isCP isChief
    isCook isDarkRPVarBlacklisted isDoor isHitman isInRoom isKeysOwned isKeysOwnedBy isLocked isMayor isMedic
    isMoneyBag isWanted jailPosCount keysUnOwnAll moneyGivingsLeft moneyRequestsLeft openF1Menu openF4Menu
    openKeysMenu openPocketMenu payPlayer requestMoney teamBanTimeLeft toggleF4Menu
  `, constants: "" },
  debug: { functions: "getinfo getlocal traceback", constants: "" },
  effect: { functions: "beamRingPoint canCreate create effectsLeft", constants: "" },
  file: { functions: `
    append asyncRead asyncReadInGame createDir delete deleteTemp exists existsInGame existsTemp find findInGame
    getWriteTempBurstBytes isDir open openInGame read readInGame readTemp rename size time write writeTemp
  `, constants: "" },
  find: { functions: `
    all allPlayers byClass byModel byName closest getMapCreatedEntity inBox inCone inPVS inRay inSphere
    playerBySteamID playerBySteamID64 playersByName sortByClosest
  `, constants: "" },
  game: { functions: `
    blastDamage bulletDamage bulletsDPSLeft bulletsLeft canFireBullets getActiveGamemode getAmmoData getAmmoID
    getAmmoMax getAmmoName getHostname getIPAddress getMap getMaxPlayers getPlayerModels getRealTickInterval
    getSunInfo getTickCount getTickInterval getTimeScale getWindSpeed getWorld hasFocus isDedicated isLan
    isMounted isPauseMenuVisible isRecordingDemo isSinglePlayer isSkyboxVisibleFromPoint isTimingOut modelExists
    physicsFrameTime realFrameTime serverFrameTime steamIDFrom64 steamIDTo64
  `, constants: "" },
  hologram: { functions: "canSpawn create hologramsLeft removeAll", constants: "" },
  hook: { functions: "add remove run runRemote", constants: "" },
  http: { functions: `
    base64Decode base64Encode canRequest get getActiveRequests getMaximumRequests post request urlDecode
    urlDropboxToRaw urlEncode urlGithubToRaw urlGoogleDriveToRaw
  `, constants: "" },
  input: { functions: `
    canLockControls enableCursor getAnalogValue getCursorPos getCursorVisible getKeyName isControlDown
    isControlLocked isGameUIVisible isKeyDown isMouseDown isShiftDown lockControls lookupBinding lookupKeyBinding
    screenToVector selectWeapon setCursorPos
  `, constants: "" },
  joystick: { functions: "getAxis getButton getName getPov numAxes numButtons numJoysticks numPovs", constants: "" },
  json: { functions: "decode encode", constants: "" },
  light: { functions: "create createProjected", constants: "" },
  material: { functions: `
    create createFromImage getColor getFloat getHeight getInt getKeyValues getMatrix getName getShader getString
    getTexture getVector getVectorLinear getWidth load
  `, constants: "" },
  math: { functions: `
    abs acos angleDifference approach approachAngle asin atan atan2 bSplinePoint bezierVector bezierVectorCubic
    binToInt calcBSplineN ceil clamp cos cosh deg distance distanceToLine easeInBack easeInBounce easeInCirc
    easeInCubic easeInElastic easeInExpo easeInOut easeInOutBack easeInOutBounce easeInOutCirc easeInOutCubic
    easeInOutElastic easeInOutExpo easeInOutQuad easeInOutQuart easeInOutQuint easeInOutSine easeInQuad
    easeInQuart easeInQuint easeInSine easeOutBack easeOutBounce easeOutCirc easeOutCubic easeOutElastic
    easeOutExpo easeOutQuad easeOutQuart easeOutQuint easeOutSine exp factorial floor fmod frexp intToBin ldexp
    lerp lerpAngle lerpVector log log10 max mean min modf nlerpQuaternion normalizeAngle pow rad rand random remap
    round sharedRandom sign sin sinh slerpQuaternion sqrt tan tanh timeFraction truncate unitConversion
  `, constants: "" },
  mesh: { functions: `
    advanceVertex createEmpty createEmptySkinned createFromObj createFromTable findConvexHull generate
    generateNormals generateTangents generateUV getModelMeshes parseObj trianglesLeft trianglesLeftRender
    writeBoneData writeColor writeNormal writePosition writeQuad writeQuadEasy writeUV writeUserData
  `, constants: "" },
  midi: { functions: "closeAllPorts closePort getChannel getCode getName getPorts isPortOpen openPort", constants: "" },
  navmesh: { functions: `
    addWalkableSeed beginGeneration clearWalkableSeeds createNavArea find getAllNavAreas getGetEditCursorPosition
    getGroundHeight getMarkedArea getNavArea getNavAreaByID getNavAreaCount getNearestNavArea getPlayerSpawnName
    isGenerating isLoaded load reset save setMarkedArea setPlayerSpawnName
  `, constants: "" },
  net: { functions: `
    abort canReadStream canWriteStream cancelStream getBitsLeft getBytesLeft getStreamProgress isStreaming
    readAngle readBit readBool readColor readData readDouble readEntity readFloat readInt readMatrix readStream
    readString readTable readType readUInt readUInt64 readVector receive send sendPVS start writeAngle writeBit
    writeBool writeColor writeData writeDouble writeEntity writeFloat writeInt writeMatrix writeStream writeString
    writeTable writeType writeUInt writeUInt64 writeVector
  `, constants: "" },
  nextbot: { functions: "canSpawn canSpawnRagdoll create nextbotsLeft ragdollsLeft", constants: "" },
  notification: { functions: "addLegacy addProgress kill", constants: "" },
  os: { functions: "clock date difftime isLinux isOSX isWindows time", constants: "" },
  particle: { functions: "create particleEmittersLeft", constants: "" },
  particleEffect: { functions: "attach getList", constants: "" },
  physenv: { functions: "getAirDensity getGravity getPerformanceSettings", constants: "" },
  prop: { functions: `
    canManipulateBones canSpawn create createComponent createCustom createRagdoll createSeat createSent
    getPropClean getPropUndo getSpawnableSents manipulateBonesLeft manipulateBonesRate propsLeft setPropClean
    setPropUndo spawnRate
  `, constants: "" },
  render: { functions: `
    add3DBeam captureImage capturePixels clear clearBuffersObeyStencil clearDepth clearRGBA clearStencil
    clearStencilBufferRectangle computeDynamicLighting computeLighting createFont createMaterial
    createRenderTarget cursorPos depthRange destroyRenderTarget destroyTexture disableScissorRect draw3DBeam
    draw3DBox draw3DLine draw3DQuad draw3DQuadEasy draw3DQuadUV draw3DSphere draw3DSprite draw3DTriangle
    draw3DTriangleUV draw3DWireframeBox draw3DWireframeSphere drawBlurEffect drawCircle drawFilledCircle drawLine
    drawPixelsRGB drawPixelsRGBA drawPixelsSubrectRGB drawPixelsSubrectRGBA drawPoly drawRect drawRectFast
    drawRectOutline drawRectRotated drawRectRotatedFast drawRoundedBox drawRoundedBoxEx drawSimpleText
    drawSimpleTextOutlined drawText drawTexturedRect drawTexturedRectFast drawTexturedRectRotated
    drawTexturedRectRotatedFast drawTexturedRectUV drawTexturedRectUVFast drawTexturedTriangleUV drawTriangle
    enableClipping enableDepth enableScissorRect end3DBeam getAmbientLightColor getAngles getBlend getColor
    getColorModulation getDefaultFont getEyePos getEyeVector getFogColor getFogDensity getFogDistances getFogMode
    getGameResolution getHDREnabled getLightColor getMatrix getResolution getScreenEffectTexture getScreenEntity
    getScreenInfo getTextSize getTint getTintRGBA getViewSetup isHUDActive isInRenderTarget isInRenderView
    overrideBlend parseMarkup pixelVisible popCustomClipPlane popMatrix popViewMatrix pushCustomClipPlane
    pushMatrix pushViewMatrix readPixel readPixelRGBA renderTargetExists renderView renderViewsLeft
    resetModelLighting resetStencil screenShake selectRenderTarget setBackgroundColor setBlend setChipOverlay
    setColor setColorModulation setCullMode setFilterMag setFilterMin setFogColor setFogDensity setFogEnd
    setFogHeight setFogMode setFogStart setFont setLightingMode setMaterial setMaterialEffectAdd
    setMaterialEffectBloom setMaterialEffectColorModify setMaterialEffectDownsample setMaterialEffectSub
    setMaterialEffectTexturize setModelLighting setRGBA setRenderTargetTexture setScreenDimensions
    setStencilCompareFunction setStencilEnable setStencilFailOperation setStencilPassOperation
    setStencilReferenceValue setStencilTestMask setStencilWriteMask setStencilZFailOperation setTextureFromScreen
    setTint setViewPort setWriteDepthToDestAlpha start3DBeam supportsHDR suppressEngineLighting traceSurfaceColor
    updateScreenEffectTexture
  `, constants: "" },
  socket: { functions: "connect connect4 connect6 tcp tcp4 tcp6 udp udp4 udp6", constants: "" },
  sound: { functions: "canCreate canEmitSound create duration emitSound emitSoundsLeft exists soundsLeft", constants: "" },
  sql: { functions: "SQLStr query tableExists tableRemove", constants: "" },
  string: { functions: `
    byte char comma dump endsWith escapeMarkup explode find format formattedTime fromColor
    getExtensionFromFilename getFileFromFilename getPathFromFilename gmatch gsub javascriptSafe left len lower
    match niceSize niceTime normalizePath patternSafe rep replace reverse right setChar split startsWith
    stripExtension sub toColor toHoursMinutesSeconds toHoursMinutesSecondsMilliseconds toMinutesSeconds
    toMinutesSecondsMilliseconds toTable trim trimLeft trimRight upper utf8char utf8codepoint utf8codes utf8force
    utf8len utf8offset
  `, constants: "" },
  table: { functions: `
    add address clearKeys collapseKeyValue concat copy copyFromTo count empty forceInsert getKeys getWinningKey
    hasValue inherit insert isEmpty isSequential keyFromValue keysFromValue lowerKeyNames maxn merge random remove
    removeByValue reverse shuffle sort sortByKey sortByMember sortDesc toString
  `, constants: "" },
  team: { functions: `
    bestAutoJoinTeam exists getAllTeams getColor getJoinable getName getNumDeaths getNumFrags getNumPlayers
    getPlayers getScore
  `, constants: "" },
  timer: { functions: `
    adjust create curtime exists frametime getTimersLeft pause realtime remove repsleft simple start stop systime
    timeleft toggle unpause
  `, constants: "" },
  trace: { functions: `
    aimVector canCreateDecal decal decalEx decalsLeft hull intersectRayWithOBB intersectRayWithPlane
    isBoxIntersectingSphere line pointContents removeDecalsAt
  `, constants: "" },
  von: { functions: "deserialize serialize", constants: "" },
  vr: { functions: `
    getEyePos getHMDAng getHMDAngularVelocity getHMDPos getHMDPose getHMDVelocities getHMDVelocity getInput
    getLeftEyePos getLeftHandAng getLeftHandAngularVelocity getLeftHandPos getLeftHandPose getLeftHandVelocities
    getLeftHandVelocity getOrigin getOriginAng getOriginPos getRightEyePos getRightHandAng
    getRightHandAngularVelocity getRightHandPos getRightHandPose getRightHandVelocities getRightHandVelocity
    isPlayerInVR usingEmptyHands
  `, constants: "" },
  wire: { functions: `
    adjustInputs adjustOutputs adjustPorts create delete getComponentName getInputSource getInputs
    getOutputTargets getOutputs getWirelink isConnected readCell readInput readOutput self serverUUID
    setComponentName triggerCell triggerInput triggerOutput
  `, constants: "" },
  xinput: { functions: "getBatteryLevel getButton getControllers getState getStick getTrigger setRumble", constants: "" }
}).map(([name, members]) => [name, readMembers(members)]));
