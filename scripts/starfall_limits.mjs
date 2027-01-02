// What functions of Starfall cannot do here although they do it in the game, for the warnings in the Starfall Helper and in the suggestions, as e2_limits.mjs
// for E2: what is only remembered, does nothing, always gives the same or fails. js/glua/game/lua/ says which of them it is.
// build_starfall_docs.mjs puts it into starfall_docs.js, run it after a change. Files of StarfallEx that are not here at all have "Only in the game".

const NOT_DRAWN = "Nobody sees it here: models are not drawn.";

/** [text, names], "prop.create" is a function of a library, "Entity:use" a method, "concmd" a function without a library */
export const STARFALL_LIMITS = [
  // No physics
  ["Nothing moves from it here: there is no physics. It only changes the speed that scripts, chips and gates read.",
    "Entity:addVelocity Entity:setVelocity Entity:applyForceCenter Player:addVelocity Hologram:setLocalVelocity "
    + "PhysObj:addVelocity PhysObj:setVelocity PhysObj:setVelocityInstantaneous PhysObj:applyForceCenter"],
  ["Only a CD Disk and the parts of its drive turn here. For everything else it only changes the speed that scripts, chips and gates read.",
    "Entity:addAngleVelocity Entity:setAngleVelocity Entity:applyAngForce Entity:applyForceOffset Entity:applyTorque "
    + "PhysObj:addAngleVelocity PhysObj:setAngleVelocity PhysObj:setAngleVelocityInstantaneous PhysObj:applyForceOffset PhysObj:applyTorque"],
  ["Nothing turns from it here: it only changes the speed that scripts read.", "Hologram:setLocalAngularVelocity"],
  ["Nothing falls here: it is only remembered.", "Entity:enableGravity PhysObj:enableGravity"],
  ["Nothing falls here, so it does nothing.", "Player:setGravity"],
  ["Changes nothing here: there is no physics. It is only remembered.",
    "Entity:setFriction Entity:setElasticity Entity:setPhysMaterial Player:setFriction PhysObj:setMaterial Entity:setUnFreezable"],
  ["Does nothing here: there is no physics.",
    "Entity:enableDrag Entity:enableSphere Entity:setContents PhysObj:enableDrag PhysObj:setDragCoefficient PhysObj:setAngleDragCoefficient "
    + "PhysObj:setDamping PhysObj:setBuoyancyRatio PhysObj:setContents PhysObj:addGameFlags PhysObj:clearGameFlags PhysObj:sleep PhysObj:wake "
    + "constraint.setElasticLength constraint.setElasticDamping constraint.setElasticConstant"],
  ["Nothing collides here: it is only remembered.", "Entity:setCollisionGroup Entity:setNocollideAll Entity:setSolid"],
  ["Never hears of anything here: nothing collides.", "Entity:addCollisionListener"],
  ["Never hears of anything here: nothing touches anything.", "Entity:setTriggerListener"],
  ["Never hears of anything here: there is no physics.", "Entity:setPhysicsUpdateListener"],
  ["Always false here: there is no physics.", "PhysObj:hasGameFlags PhysObj:isAsleep PhysObj:isDragEnabled"],
  ["Always 0 here: there is no physics.", "PhysObj:getDamping PhysObj:getStress"],
  ["Always empty here: nothing collides, and models have no shape but a box.", "PhysObj:getFrictionSnapshot PhysObj:getMesh PhysObj:getMeshConvexes"],
  ["Holds nothing here: there is no physics. Only functions that look for constraints know of it.",
    "constraint.weld constraint.axis constraint.ballsocket constraint.ballsocketadv constraint.elastic constraint.rope constraint.slider "
    + "constraint.nocollide constraint.keepupright"],
  ["Does nothing here: there is nothing of the map to take off.", "Entity:removeInternalConstraint"],

  // Props, holograms and other entities
  ["Always fails here: there are no meshes, ragdolls or other entities that it could make.", "prop.createCustom prop.createRagdoll prop.createSent"],
  ["Always fails here: a screen or a HUD needs a card, which only the user can add.", "prop.createComponent"],
  ["Always fails here: there are no custom props.", "Entity:setCustomPropForces Entity:setCustomPropShadowForce"],
  ["Always fails here: there are no ragdolls.", "Entity:setRagdollPos"],
  ["It is in the world for scripts, but it is not drawn, does not fall and does not collide.", "prop.create prop.createSeat"],
  ["It is in the world for scripts, but it is not drawn.", "hologram.create"],
  ["Does nothing here: nobody can undo what a chip has made.", "prop.setPropUndo"],
  [NOT_DRAWN,
    "Hologram:draw Hologram:setAnimation Hologram:setClip Hologram:setCullMode Hologram:setFilterMag Hologram:setFilterMin "
    + "Hologram:setPlayerColor Hologram:setRenderGroup Hologram:setRenderMatrix Hologram:suppressEngineLighting "
    + "Entity:draw Entity:setBodygroup Entity:setDrawShadow Entity:setIK Entity:setLOD Entity:setLightingOriginEntity Entity:setMaterial Entity:setMesh "
    + "Entity:setMeshMaterial Entity:setRenderBounds Entity:setRenderFX Entity:setRenderMode Entity:setSheetColor Entity:setSkin Entity:setSubMaterial "
    + "Entity:setTrails Entity:removeTrails Player:setWeaponColor"],
  ["Does nothing here: there is no map to keep it for.", "Entity:setPersistent"],
  ["Does nothing here: both sides always know all entities.", "Entity:setPreventTransmit"],
  ["Does nothing here: nobody has a physics gun.", "Entity:disablePhysgun"],
  ["Always true here: everything is seen.", "Entity:testPVS"],
  ["Always false here: both sides always know all entities.", "Entity:isDormant"],
  ["Always false here: nobody carries anything.", "Entity:isPlayerHolding"],
  ["Always 0 here: there is no water.", "Entity:getWaterLevel"],
  ["Always 1 here: nothing changes the size of a model.", "Entity:getModelScale"],
  ["Always -1 here: nothing was made by a map.", "Entity:mapCreationID"],
  ["Finds nothing here: nothing was made by a map.", "find.getMapCreatedEntity"],
  ["Always empty here: the game does not save anything.", "Entity:getSaveTable Entity:getInternalVariable"],
  ["Nothing burns here: scripts only read that it does.", "Entity:ignite Player:ignite"],
  ["It is only removed here: there are no pieces of it.", "Entity:breakEnt"],

  // Models
  ["Models have no bones here, so there is nothing to find.",
    "Entity:getBoneCount Entity:getBoneMatrix Entity:getBoneName Entity:getBoneParent Entity:getChildBones Entity:lookupBone "
    + "Entity:translateBoneToPhysBone Entity:translatePhysBoneToBone Entity:getManipulateBoneAngles Entity:getManipulateBoneJiggle "
    + "Entity:getManipulateBonePosition Entity:getManipulateBoneScale"],
  ["Does nothing here or fails: models have no bones.",
    "Entity:manipulateBoneAngles Entity:manipulateBoneJiggle Entity:manipulateBonePosition Entity:manipulateBoneScale Entity:setBoneMatrix Entity:setupBones"],
  ["Finds nothing here: models have no attachments.",
    "Entity:getAttachment Entity:getAttachments Entity:getAttachmentParent Entity:lookupAttachment"],
  ["Finds nothing here: models have no animations.",
    "Entity:getSequence Entity:getSequenceCount Entity:getSequenceInfo Entity:getSequenceList Entity:getSequenceName Entity:lookupSequence "
    + "Entity:sequenceDuration Entity:isSequenceFinished Entity:getPose Entity:getPoseCount Entity:getPoseIndex Entity:getPoseName Entity:getPoseRange"],
  ["Does nothing here: models have no animations.",
    "Entity:setPose Player:playGesture Player:resetGesture Player:setGestureWeight Player:setAnimation Player:resetAnimation "
    + "Player:setAnimationActivity Player:setAnimationAutoAdvance Player:setAnimationBounce Player:setAnimationLoop Player:setAnimationProgress "
    + "Player:setAnimationRange Player:setAnimationRate Player:setAnimationTime"],
  ["Does nothing here: models have no faces.", "Entity:setEyeTarget Entity:setFlexScale Entity:setFlexWeight"],
  ["Finds nothing here: models have no faces.",
    "Entity:getFlexBounds Entity:getFlexByName Entity:getFlexName Entity:getFlexScale Entity:getFlexWeight Entity:getFlexes Entity:hasFlexManipulations"],
  ["Finds nothing here: no model is loaded.",
    "Entity:getBodygroupCount Entity:getBodygroupName Entity:getBodygroups Entity:lookupBodygroup Entity:getMaterials Entity:getHitBoxBone "
    + "Entity:getHitBoxBounds Entity:getHitBoxCount Entity:getHitBoxHitGroup Entity:getHitBoxSet Entity:getHitBoxSetCount Entity:getBrushPlane "
    + "Entity:getBrushPlaneCount Entity:getBrushSurfaces mesh.getModelMeshes"],

  // Damage and weapons
  ["Always fails here: nothing gets damaged.", "Entity:applyDamage game.bulletDamage"],
  ["Does nothing here: nothing gets damaged.", "game.blastDamage"],
  ["Never hears of anything here: nothing gets damaged.", "Entity:setDamageListener"],
  ["Always 0 here: nothing gets damaged.", "Player:lastHitGroup"],
  ["Always fails here: there are no weapons.", "Player:giveWeapon Player:dropWeapon Player:setAmmo"],
  ["Does nothing here: there are no weapons.", "Player:stripAmmo Player:stripWeapon Player:stripWeapons Vehicle:stripDriver input.selectWeapon"],
  ["Finds nothing here: there are no weapons.",
    "Player:getActiveWeapon Player:getWeapon Player:getWeapons Player:getViewModel Player:getAmmoCount game.getAmmoData game.getAmmoID game.getAmmoMax game.getAmmoName"],
  ["Finds nothing here: there are no ragdolls.", "Player:getDeathRagdoll"],

  // Players
  ["Always fails here: nobody walks in this world.",
    "Player:setCrouchedWalkSpeed Player:setDuckSpeed Player:setJumpPower Player:setLadderClimbSpeed Player:setMaxSpeed Player:setRunSpeed "
    + "Player:setSlowWalkSpeed Player:setStepSize Player:setUnDuckSpeed Player:setWalkSpeed"],
  ["Always fails here: nothing changes the size of a model.", "Player:setModelScale"],
  ["Always the usual value here: nobody walks in this world.",
    "Player:getCrouchedWalkSpeed Player:getDuckSpeed Player:getJumpPower Player:getLadderClimbSpeed Player:getMaxSpeed Player:getRunSpeed "
    + "Player:getSlowWalkSpeed Player:getStepSize Player:getUnDuckSpeed Player:getWalkSpeed"],
  ["Always fails here: there are no suits.", "Player:equipSuit Player:removeSuit Player:setMaxArmor Player:setSuitPower"],
  ["Always the usual value here: there are no suits.", "Player:getMaxArmor Player:getSuitPower Player:isSuitEquipped"],
  ["Does nothing here: the view of the player is not drawn.", "Player:setViewEntity render.screenShake"],
  ["Always false here: use keyDown() or the hook KeyPress.", "Player:keyDownLast Player:keyPressed Player:keyReleased"],
  ["Always false here.", "Player:isFrozen Player:isMuted Player:isPlayingTaunt Player:isTimingOut Player:shouldDrawLocalPlayer"],
  ["Always 0 here.", "Player:getPacketLoss Player:getTimeoutSeconds Player:voiceVolume"],
  ["Always \"none\" here: nobody has a list of friends.", "Player:getFriendStatus"],
  ["Finds nothing here: nobody holds on to an entity.", "Player:getEntityInUse"],
  ["Always 90 here: the view of the player is not drawn.", "Player:getFOV"],
  ["Always 0 here: teams have no points of their own.", "team.getScore"],
  ["Always false here: nobody chooses a team.", "team.getJoinable"],

  // Vehicles: there are only seats
  ["Does nothing here: there are only seats, and the view from them is not drawn.", "Vehicle:setCameraDistance Vehicle:setThirdPersonMode"],
  ["Always the same here: there are only seats, and the view from them is not drawn.", "Vehicle:getCameraDistance Vehicle:getThirdPersonMode"],
  ["Finds nothing here: there are only seats.", "Vehicle:checkExitPoint"],
  ["Always 0 here: there are only seats, which do not drive.", "Vehicle:getHLSpeed Vehicle:getSpeed"],

  // Drawing: screens and HUDs are drawn, the view of the player is not
  ["Does nothing here: the view of the player is not drawn.",
    "render.renderView render.setFogColor render.setFogDensity render.setFogEnd render.setFogHeight render.setFogMode render.setFogStart"],
  ["Always the same here: the view of the player is not drawn.",
    "render.getFogColor render.getFogDensity render.getFogDistances render.getFogMode render.getHDREnabled render.pixelVisible"],
  ["Always white here: there is no light in this world.",
    "render.computeDynamicLighting render.computeLighting render.getAmbientLightColor render.getLightColor render.traceSurfaceColor"],
  ["Does nothing here.", "render.depthRange render.popCustomClipPlane render.pushCustomClipPlane render.setWriteDepthToDestAlpha"],
  ["Always empty here: there is no picture of the view of the player.", "render.updateScreenEffectTexture"],
  ["Does nothing here: nothing of the world is drawn.", "trace.decal trace.decalEx trace.removeDecalsAt"],

  // The rest
  ["Always blocked here.", "concmd"],
  ["Does nothing here: a page may not change the clipboard by itself.", "setClipboardText"],
  ["Does nothing here: a page cannot move the cursor.", "input.setCursorPos"],
  ["Always 0 here: gamepads are not read.", "input.getAnalogValue"],
  ["Always false here: the page has no such menu.", "input.isGameUIVisible"],
  ["Always 0 here: nobody knows how long a sound is before it is loaded.", "sound.duration"],
  ["Always empty here: there is no map.", "game.getSunInfo trace.pointContents"],
  ["Always false here: there is no map.", "game.isSkyboxVisibleFromPoint"]
];

/** The same for hooks. */
export const STARFALL_HOOK_LIMITS = [
  ["Never comes here: nobody carries anything, and nobody has a physics gun.",
    "GravGunOnDropped GravGunOnPickedUp GravGunPunt OnPhysgunFreeze OnPhysgunPickup OnPhysgunReload OnPlayerPhysicsDrop OnPlayerPhysicsPickup PhysgunDrop "
    + "PhysgunPickup PlayerUnfrozeObject"],
  ["Never comes here: nothing gets damaged.",
    "EntityFireBullets EntityTakeDamage OnNPCKilled PlayerHurt PostEntityFireBullets PostEntityTakeDamage PropBreak"],
  ["Never comes here: there are no weapons.", "PlayerAmmoChanged PlayerCanPickupWeapon PlayerSwitchWeapon"],
  ["Never comes here: the view of the player is not drawn.",
    "CalcView CalcViewModelView HUDShouldDraw HologramMatrix PostDraw2DSkyBox PostDrawOpaqueRenderables PostDrawPlayer PostDrawSkyBox "
    + "PostDrawTranslucentRenderables PreDrawOpaqueRenderables PreDrawPlayer PreDrawSkyBox PreDrawTranslucentRenderables PreDrawViewModels RenderScene "
    + "SetupSkyboxFog SetupWorldFog ShouldDrawPlayer"],
  ["Never comes here: nobody walks in this world.",
    "AdjustMouseSensitivity CreateMove DoAnimationEvent EndEntityDriving FinishMove MouseMoved OnEntityWaterLevelChanged OnPlayerHitGround OnPlayerJump "
    + "PlayerFootstep PlayerNoClip SetupMove StartEntityDriving"],
  ["Never comes here.",
    "ChatTextChanged EntityEmitSound FinishChat NetworkEntityCreated NotifyShouldTransmit OnContextMenuClose OnContextMenuOpen PlayerChangename "
    + "PlayerConnect PlayerDisconnect PlayerEndVoice PlayerSpray PlayerStartVoice PlayerSwitchFlashlight StartChat"]
];

/** Where functions are whose comments in StarfallEx do not say it. tests/unit/starfall_completion.test.mjs looks for them in a chip. */
export const STARFALL_REALMS = {
  server: "PhysObj:addGameFlags PhysObj:clearGameFlags PhysObj:enableDrag PhysObj:enableGravity PhysObj:enableMotion PhysObj:getDamping PhysObj:getVolume "
    + "PhysObj:hasGameFlags PhysObj:isDragEnabled PhysObj:setAngleDragCoefficient PhysObj:setDamping PhysObj:setDragCoefficient Vehicle:useEnable",
  client: "mesh.writeBoneData"
};

/** The file is here, but what the function needs of the game is not. */
export const STARFALL_MISSING = "game.isTimingOut";
