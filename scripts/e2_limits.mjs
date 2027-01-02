// What functions and events of E2 cannot do here although they do it in the game, for the warnings in the E2 Helper and in the suggestions.
// build_e2_docs.mjs puts it into e2_docs.js, run it after a change. Functions that are not here at all have "Only in the game" and need no text.
//
// Each text has its functions: "name" is all of them with this name, "name(e:s)" only this one, "(xcd:)" all methods of a type. What is said
// of one function goes before what is said of a name, and that before a type. "Fails": only @strict stops a chip then, others go on with an empty value.

const NO_VISIBLE_MODELS = "Nobody sees it here: models are not drawn.";

/** [text, names] */
export const FUNCTION_LIMITS = [
  // No physics
  ["Nothing moves from it here: there is no physics. It only changes the speed that chips and gates read.",
    "applyForce propSetVelocity propSetVelocityInstant setVelocity setVelocityInstant"],
  ["Only a CD Disk and the parts of its drive turn here. For everything else it only changes the speed that chips and gates read.",
    "applyOffsetForce applyAngForce applyTorque propSetAngVelocity propSetAngVelocityInstant setAngVelocity"],
  ["Nothing falls here: it is only remembered.", "propGravity(e:n) boneGravity"],
  ["Changes nothing here: there is no physics. It is only remembered.", "propSetFriction propSetElasticity propPhysicalMaterial(e:s)"],
  ["Does nothing here: there is no physics.", "propSleep propDrag propSetBuoyancy setCollisions setDrag setBuoyancy setLength setConstant setDamping"],
  ["Nothing collides here: it is only remembered.", "setCollisionGroup noCollideAll"],
  ["Holds nothing here: there is no physics. Only functions that look for constraints know of it.",
    "axis ballsocket weldAng weld slider noCollide rope hydraulic winch"],
  ["Does nothing here: nobody can undo what a chip has made.", "enableConstraintUndo"],
  ["Never hears of anything here: nothing collides.", "trackCollision"],
  ["Always fails here: nothing collides, so there is no data of a collision.", "(xcd:)"],
  ["Always 0 here: nothing collides.", "isPenetrating"],

  // Props, seats and other entities
  ["It is in the world for chips, but it is not drawn, does not fall and does not collide.", "propSpawn seatSpawn"],
  ["Does nothing here: the effect is not drawn.", "propSpawnEffect"],
  [NO_VISIBLE_MODELS, "propDraw propShadow setMaterial(e:s) setSubMaterial setSkin setRenderMode setRenderFX setPlayerColor setWeaponColor"],
  ["Does nothing here: nothing gets damaged.", "propMakeBreakable"],
  ["Does nothing here: there is no map to keep it for.", "propMakePersistent"],
  ["Always fails here: there are no other entities that it could make.", "sentSpawn"],
  ["Always fails here: there is no list of entities with data.",
    "sentGetData sentGetDataType sentGetDataTypes sentGetDataDefaultValue sentGetDataDefaultValues sentGetDataDescription sentGetDataDescriptions"],
  ["Always empty here: there is no list of entities.", "sentGetWhitelisted"],
  ["Always 0 here: there are no other entities that it could make.", "sentCanCreate(s)"],
  ["Nearly always 0 here: only Lua can set something on fire.", "isOnFire"],
  ["Always 0 here: there are no NPCs.", "isNPC isNextBot"],
  ["Always 0 here: there are no ragdolls.", "isRagdoll"],
  ["Always 0 here: there is no water.", "isUnderWater"],
  ["Always 0 here: nobody carries anything.", "isPlayerHolding"],
  ["Always 0 here: there are no weapons.", "isWeapon"],
  ["Does nothing here: nobody has weapons.", "podStripWeapons"],
  ["Always fails for a seat that a chip has made, in the game too. There are no other seats here.", "podSetName"],
  ["Always -1 here: nothing was made by a map.", "mapCreationID"],
  ["Always 1 here: nothing changes the size of a model.", "getModelScale"],
  ["Finds nothing here: only a map gives entities the names that it looks for.", "findByName"],
  ["Does nothing, in the game too: a mistake in Wiremod. Use the one that takes an entity.",
    "findExcludePlayerProps(s) findIncludePlayerProps(s) findAllowPlayerProps(s) findDisallowPlayerProps(s)"],
  ["Always fails here: nothing has links.", "linkTo unlinkFrom clearLinks"],
  ["Width, color and material of the wire change nothing here.", "createWire(e:essnvs)"],

  // Models
  ["Models have no bones here: an entity with physics has one, which is all of it.", "bone(e:n) bones boneCount"],
  ["Models have no bones here, so there is nothing to find.", "getBoneName toModelBone fromModelBone"],
  ["Always an error, in the game too: a mistake in Wiremod.", "velL(b:) setPhysicalMaterial setAngVelocityInstant"],
  ["Always fails here: there are no ragdolls.", "makeStatue"],
  ["There are no ragdolls here: it takes the whole entity as the only bone.",
    "ragdollFreeze ragdollGetAng ragdollGetPose ragdollSetAng ragdollSetPos ragdollSetPose"],
  ["Does nothing here: models have no faces.", "setEyeTarget setEyeTargetLocal setEyeTargetWorld setFlexScale setFlexWeight"],
  ["Parents to the entity itself here: models have no attachments.", "parentToAttachment holoParentAttachment"],

  // Holograms and effects
  ["It is in the world for chips, but holograms are not drawn here.", "holoCreate"],
  ["Nobody sees it here: holograms are not drawn.",
    "holoAlpha holoBodygroup holoBonemerge holoClip holoClipEnabled holoColor holoDisableShading holoInvertModel holoMaterial holoPlayerColor "
    + "holoRenderFX holoShadow holoSkin holoVisible"],
  ["Always 1 here: models have only one look.", "holoBodygroups"],
  ["Always fails here: models have no bones.", "holoBoneAng holoBonePos holoBoneScale"],
  ["Parents to the entity itself here: models have no bones.", "holoParentBone"],
  ["Models have no animations here, so there is nothing to play and nothing to find.",
    "holoAnim holoAnimLength holoAnimNum holoGetAnimFrame holoGetAnimGroundSpeed holoGetAnims holoSetAnimFrame holoSetAnimSpeed"],
  ["Models have no poses here, so there is nothing to set and nothing to find.", "holoClearPoses holoGetPose holoGetPoseRange holoGetPoses holoSetPose"],
  ["Draws nothing here: there are no effects.", "play"],

  // Players
  ["Always the same here: the player does not move and does not look around.", "eye eyeAngles eyeAnglesVehicle aimPos aimNormal"],
  ["It always goes the same way here: the player does not move and does not look around.", "eyeTrace eyeTraceCursor"],
  ["Always no entity here: the player does not look at anything.", "aimEntity"],
  ["Always 0 here: this never happens to the player.", "isCrouch isFlashlightOn isSpeaking isTyping inNoclip inGodMode"],
  ["Always 0 here: nobody counts it.", "frags deaths ping teamScore teamDeaths teamFrags"],
  ["Always white here: teams have no colors.", "teamColor"],
  ["Always empty here: nobody knows the friends of the player.", "friends steamFriends"],
  ["Always 0 here: nobody knows the friends of the player.", "isSteamFriend"],
  ["Only 1 for the same player here: nobody knows the friends of the player.", "trusts"],
  ["Never happens here: there is only one player, who is always there.",
    "runOnPlayerConnect playerConnectClk runOnPlayerDisconnect playerDisconnectClk lastDisconnectedPlayer"],
  ["Never happens here: the player is there from the beginning.", "runOnSpawn spawnClk lastSpawnTime lastSpawnedPlayer"],
  ["Nobody dies here except by killPod().", "runOnDeath deathClk lastDeathTime lastDeathVictim"],
  ["Always no entity here: nobody dies except by killPod().", "lastDeathInflictor lastDeathAttacker"],
  ["Always 0 here: the player does not move.", "(xuc:) (xmv:)"],

  // Rangers
  ["Only entities stop it here: there is no map.", "ranger rangerOffset rangerAngle rangerHull rangerAngleHull rangerOffsetHull"],
  ["Always 0 here: there is no map that a ranger could hit.", "hitWorld hitSky distanceLeftSolid fractionLeftSolid"],
  ["Changes nothing here: there is no water.", "rangerHitWater"],
  ["Changes nothing here: there is no map.", "rangerIgnoreWorld"],
  ["Always empty here: entities have no material of their surface.", "matType"],
  ["Always \"generic\" here: models have no groups.", "hitGroup"],

  // The rest
  ["Does nothing here and returns 0: there is no console of the game.", "concmd"],
  ["Always 0 here: there are no limits of the game.", "maxOfType"],
  ["Always 0 here: players get no damage.", "playerDamage"],
  ["Always 0 here: nobody knows how long a sound is before it is loaded.", "soundDuration"],
  ["Only remembered here: it does not change the sound.", "soundDSP(nn) soundDSP(sn) soundLevel(nn) soundLevel(sn)"],
  ["Nothing waits here: all changes are on the screen after the chip has run.", "egpQueue egpClearQueue egpCanSendUmsg egpBytesLeft"]
];

/** [text, names of events] */
export const EVENT_LIMITS = [
  ["Never happens here: nothing collides.", "entityCollision"],
  ["Never happens here: nothing gets damaged.", "entityDamage"],
  ["Never happens here: there are no weapons.", "weaponPickup weaponSwitched"],
  ["Never happens here: nobody can carry an entity.",
    "playerPhysgunPickup playerPhysgunDrop playerGravGunPickup playerGravGunDrop playerPhysicsPickup playerPhysicsDrop"],
  ["Never happens here: there is only one player, who is always there.", "playerConnected playerDisconnected"],
  ["Never happens here: the player is there from the beginning.", "playerSpawn"],
  ["Never happens here: the player does not move.", "playerMove"],
  ["Nearly never happens here: only Lua can change the team.", "playerChangedTeam"],
  ["Nobody dies here except by killPod().", "playerDeath"]
];
