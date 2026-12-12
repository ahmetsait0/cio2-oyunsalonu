'use client';

import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { CapsuleCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import {
  CAFE_PROPS,
  INTERACTION_CONSTANTS,
  OKEY_SEATS,
  TAVLA_SEATS,
} from '@kafe101/shared';
import { soundManager } from '@/lib/sound-manager';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useMultiplayerStore } from '@/stores/use-multiplayer-store';
import { useOkeyStore } from '@/stores/use-okey-store';
import { useSettingsStore } from '@/stores/use-settings-store';
import { useSocialStore } from '@/stores/use-social-store';
import { useTavlaStore } from '@/stores/use-tavla-store';
import { transientMotion } from '@/stores/use-transient-store';

const SIT_DURATION_SEC = 0.45;
const STAND_DURATION_SEC = 0.36;
const EYE_OFFSET_FROM_BODY = 0.78; // Capsule center ~0.82 -> eye height ~1.60m

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Rapier kapsül fizik tabanlı FPS kontrolcüsü +
 * Okey masası sandalyelerine pürüzsüz kamera lerp geçişi +
 * Otururken serbest imleç ve sağ tık basılı tutarak etrafa bakma.
 */
export function FpsController() {
  const { camera, gl } = useThree();
  const bodyRef = useRef<RapierRigidBody>(null);
  const posture = useCafeStore((s) => s.posture);
  const hasEnteredCafe = useCafeStore((s) => s.hasEnteredCafe);

  // Tuş durumları
  const keysRef = useRef<Record<string, boolean>>({});
  const jumpQueuedRef = useRef(false);
  const groundedFramesRef = useRef(0);
  const prevEnteredRef = useRef(false);
  const bobPhaseRef = useRef(0);
  const lastStepIndexRef = useRef(0);
  const shakeQuat = useRef(new THREE.Quaternion());
  const shakeEuler = useRef(new THREE.Euler(0, 0, 0, 'YXZ'));

  // Kamera geçiş durumu (STANDING <-> SEATED)
  const transitionRef = useRef<{
    active: boolean;
    mode: 'sit' | 'stand';
    elapsed: number;
    duration: number;
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    fromQuat: THREE.Quaternion;
    toQuat: THREE.Quaternion;
  }>({
    active: false,
    mode: 'sit',
    elapsed: 0,
    duration: SIT_DURATION_SEC,
    fromPos: new THREE.Vector3(),
    toPos: new THREE.Vector3(),
    fromQuat: new THREE.Quaternion(),
    toQuat: new THREE.Quaternion(),
  });

  // Otururken sağ tık ile serbest bakış ofsetleri
  const seatedLookRef = useRef({
    rmbDown: false,
    baseQuat: new THREE.Quaternion(),
    yawOffset: 0,
    pitchOffset: 0,
    targetYawOffset: 0,
    targetPitchOffset: 0,
  });

  // Yeniden kullanılabilir geçici vektörler (GC sıfır)
  const forwardVec = useRef(new THREE.Vector3());
  const rightVec = useRef(new THREE.Vector3());
  const moveVec = useRef(new THREE.Vector3());
  const upVec = useRef(new THREE.Vector3(0, 1, 0));
  const tempMat = useRef(new THREE.Matrix4());
  const tempEuler = useRef(new THREE.Euler(0, 0, 0, 'YXZ'));
  const offsetQuat = useRef(new THREE.Quaternion());
  const yAxis = useRef(new THREE.Vector3(0, 1, 0));
  const xAxis = useRef(new THREE.Vector3(1, 0, 0));
  const yawQuat = useRef(new THREE.Quaternion());
  const pitchQuat = useRef(new THREE.Quaternion());

  // İlk kamerayı ve yeni kahvehane girişinde Rapier gövdesini başlangıç noktasına sıfırla
  useEffect(() => {
    if (hasEnteredCafe && !prevEnteredRef.current) {
      keysRef.current = {};
      jumpQueuedRef.current = false;
      if (bodyRef.current) {
        bodyRef.current.setTranslation(
          {
            x: CAFE_PROPS.spawnPoint[0],
            y: CAFE_PROPS.spawnPoint[1],
            z: CAFE_PROPS.spawnPoint[2],
          },
          true
        );
        bodyRef.current.setLinvel({ x: 0, y: 0, z: 0 }, true);
      }
      camera.position.set(
        CAFE_PROPS.spawnPoint[0],
        INTERACTION_CONSTANTS.eyeHeightStanding,
        CAFE_PROPS.spawnPoint[2]
      );
      camera.lookAt(0, 1.15, 0);
    }
    prevEnteredRef.current = hasEnteredCafe;
  }, [camera, hasEnteredCafe]);

  useEffect(() => {
    camera.position.set(
      CAFE_PROPS.spawnPoint[0],
      INTERACTION_CONSTANTS.eyeHeightStanding,
      CAFE_PROPS.spawnPoint[2]
    );
    camera.lookAt(0, 1.15, 0);
  }, [camera]);

  // Klavye ve otururken sağ-tık fare dinleyicileri
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLElement &&
        (e.target.tagName === 'INPUT' ||
          e.target.tagName === 'TEXTAREA' ||
          e.target.tagName === 'SELECT' ||
          e.target.isContentEditable)
      ) {
        return;
      }
      keysRef.current[e.code] = true;
      const st = useCafeStore.getState();
      const menuOpen = useSocialStore.getState().beverageMenuOpen;

      if (e.code === 'Tab' && st.hasEnteredCafe) {
        e.preventDefault();
      }

      if (e.code === 'Space' && !e.repeat && !st.isPaused && !st.scorepadOpen && !menuOpen) {
        if (st.posture === 'STANDING') {
          jumpQueuedRef.current = true;
        } else if (st.posture === 'SEATED') {
          e.preventDefault();
          if (st.activeTable === 'tavla') {
            useTavlaStore.getState().rollDice();
          } else {
            const okey = useOkeyStore.getState();
            if (okey.gameState?.phase === 'ROLLING_DICE' && !okey.isDiceRolling) {
              okey.requestDiceRoll();
            }
          }
        }
      }

      // Masadan kalkma ([F] tuşu — TAB artık Adisyon/Skor Kağıdını açar)
      if (e.code === 'KeyF' && !e.repeat) {
        if (st.posture === 'SEATED' && !st.isPaused && !st.scorepadOpen && !menuOpen) {
          if (st.activeTable === 'tavla') {
            useTavlaStore.getState().standFromTavla();
          } else {
            st.startStandTransition();
          }
        }
      }

      // Otururken kamerayı tekrar masaya odakla (R tuşu)
      if (e.code === 'KeyR' && !e.repeat) {
        if (st.posture === 'SEATED') {
          seatedLookRef.current.targetYawOffset = 0;
          seatedLookRef.current.targetPitchOffset = 0;
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };

    const dragState = { active: false, lastX: 0, lastY: 0 };

    const onMouseDown = (e: MouseEvent) => {
      const st = useCafeStore.getState();
      if (e.button === 2 && st.posture === 'SEATED') {
        seatedLookRef.current.rmbDown = true;
        dragState.lastX = e.clientX;
        dragState.lastY = e.clientY;
        return;
      }
      if (
        (e.button === 0 || e.button === 2) &&
        st.posture === 'STANDING' &&
        st.hasEnteredCafe &&
        !st.isPaused &&
        !st.scorepadOpen
      ) {
        dragState.active = true;
        dragState.lastX = e.clientX;
        dragState.lastY = e.clientY;
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 2) {
        seatedLookRef.current.rmbDown = false;
      }
      dragState.active = false;
    };

    const onMouseMove = (e: MouseEvent) => {
      const st = useCafeStore.getState();

      // Otururken sağ tık basılı tutarak etrafa bakma
      if (seatedLookRef.current.rmbDown && st.posture === 'SEATED') {
        const dx = e.movementX || e.clientX - dragState.lastX;
        const dy = e.movementY || e.clientY - dragState.lastY;
        dragState.lastX = e.clientX;
        dragState.lastY = e.clientY;

        const sensitivity = 0.0032 * useSettingsStore.getState().mouseSensitivity;
        const maxYaw = THREE.MathUtils.degToRad(110);
        const minPitch = THREE.MathUtils.degToRad(-32);
        const maxPitch = THREE.MathUtils.degToRad(52);

        seatedLookRef.current.targetYawOffset = THREE.MathUtils.clamp(
          seatedLookRef.current.targetYawOffset - dx * sensitivity,
          -maxYaw,
          maxYaw
        );
        seatedLookRef.current.targetPitchOffset = THREE.MathUtils.clamp(
          seatedLookRef.current.targetPitchOffset - dy * sensitivity,
          minPitch,
          maxPitch
        );
        return;
      }

      // Ayaktayken fare ile bakış (Pointer Lock aktifse doğrudan movementX/Y, değilse sürükleme yedeği)
      if (
        st.posture === 'STANDING' &&
        st.hasEnteredCafe &&
        !st.isPaused &&
        !st.scorepadOpen &&
        !useSocialStore.getState().beverageMenuOpen
      ) {
        const isLocked = document.pointerLockElement === gl.domElement;
        if (isLocked) {
          const dx = THREE.MathUtils.clamp(e.movementX || 0, -250, 250);
          const dy = THREE.MathUtils.clamp(e.movementY || 0, -250, 250);
          if (dx !== 0 || dy !== 0) {
            const sens = 0.0022 * useSettingsStore.getState().mouseSensitivity;
            tempEuler.current.setFromQuaternion(camera.quaternion, 'YXZ');
            tempEuler.current.y -= dx * sens;
            tempEuler.current.x = THREE.MathUtils.clamp(
              tempEuler.current.x - dy * sens,
              -Math.PI * 0.44,
              Math.PI * 0.44
            );
            tempEuler.current.z = 0;
            camera.quaternion.setFromEuler(tempEuler.current);
          }
          return;
        }

        if (dragState.active) {
          const dx = e.clientX - dragState.lastX;
          const dy = e.clientY - dragState.lastY;
          dragState.lastX = e.clientX;
          dragState.lastY = e.clientY;

          const sens = 0.004 * useSettingsStore.getState().mouseSensitivity;
          tempEuler.current.setFromQuaternion(camera.quaternion, 'YXZ');
          tempEuler.current.y -= dx * sens;
          tempEuler.current.x = THREE.MathUtils.clamp(
            tempEuler.current.x - dy * sens,
            -Math.PI * 0.44,
            Math.PI * 0.44
          );
          tempEuler.current.z = 0;
          camera.quaternion.setFromEuler(tempEuler.current);
        }
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      if (useCafeStore.getState().hasEnteredCafe) {
        e.preventDefault();
      }
    };

    const onPointerLockChange = () => {
      const locked = document.pointerLockElement === gl.domElement;
      const st = useCafeStore.getState();
      st.setPointerLocked(locked);

      // Yalnızca ayaktayken ESC ile pointer lock çıkıldıysa duraklatma menüsünü aç
      // (İçecek menüsü, adisyon veya sohbet yazma sırasında imleç çıkışı oyunu duraklatmamalı)
      if (
        !locked &&
        st.hasEnteredCafe &&
        st.posture === 'STANDING' &&
        !st.scorepadOpen &&
        !st.chatInputFocused &&
        !useSocialStore.getState().beverageMenuOpen
      ) {
        st.pauseFromPointerUnlock();
      }
      if (locked) {
        st.setPaused(false);
      }
    };

    const onBlur = () => {
      keysRef.current = {};
      seatedLookRef.current.rmbDown = false;
      dragState.active = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('blur', onBlur);
    document.addEventListener('pointerlockchange', onPointerLockChange);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
    };
  }, [camera, gl.domElement]);

  // Posture değişikliklerinde (oturma / kalkma) pürüzsüz kamera geçişini kur
  useEffect(() => {
    const st = useCafeStore.getState();
    const seat =
      st.activeTable === 'tavla'
        ? st.activeTavlaSeat !== null
          ? TAVLA_SEATS[st.activeTavlaSeat]
          : null
        : st.activeSeatIndex !== null
          ? OKEY_SEATS[st.activeSeatIndex]
          : null;

    if (posture === 'TRANSITIONING_TO_SEAT' && seat) {
      soundManager.play('chair_scrape', seat.chairPosition, 0.78);
      // Otururken imleç serbest kalmalı
      if (document.pointerLockElement) {
        document.exitPointerLock();
      }

      const toPos = new THREE.Vector3(
        seat.seatedEyePosition[0],
        seat.seatedEyePosition[1],
        seat.seatedEyePosition[2]
      );
      const lookTarget = new THREE.Vector3(
        seat.seatedLookTarget[0],
        seat.seatedLookTarget[1],
        seat.seatedLookTarget[2]
      );
      tempMat.current.lookAt(toPos, lookTarget, upVec.current);
      const toQuat = new THREE.Quaternion().setFromRotationMatrix(tempMat.current);

      seatedLookRef.current.baseQuat.copy(toQuat);
      seatedLookRef.current.yawOffset = 0;
      seatedLookRef.current.pitchOffset = 0;
      seatedLookRef.current.targetYawOffset = 0;
      seatedLookRef.current.targetPitchOffset = 0;

      transitionRef.current = {
        active: true,
        mode: 'sit',
        elapsed: 0,
        duration: SIT_DURATION_SEC,
        fromPos: camera.position.clone(),
        toPos,
        fromQuat: camera.quaternion.clone(),
        toQuat,
      };

      if (bodyRef.current) {
        bodyRef.current.setLinvel({ x: 0, y: 0, z: 0 }, true);
        bodyRef.current.setTranslation(
          { x: seat.standUpPosition[0], y: 0.85, z: seat.standUpPosition[2] },
          true
        );
      }
      return;
    }

    if (posture === 'TRANSITIONING_TO_STAND' && seat) {
      soundManager.play('chair_scrape', seat.chairPosition, 0.72);
      if (useMultiplayerStore.getState().playMode === 'multiplayer' && st.activeTable === 'okey') {
        void useMultiplayerStore.getState().requestStand();
      }

      const toPos = new THREE.Vector3(
        seat.standUpPosition[0],
        INTERACTION_CONSTANTS.eyeHeightStanding,
        seat.standUpPosition[2]
      );
      tempEuler.current.set(-0.24, seat.standUpYaw, 0, 'YXZ');
      const toQuat = new THREE.Quaternion().setFromEuler(tempEuler.current);

      transitionRef.current = {
        active: true,
        mode: 'stand',
        elapsed: 0,
        duration: STAND_DURATION_SEC,
        fromPos: camera.position.clone(),
        toPos,
        fromQuat: camera.quaternion.clone(),
        toQuat,
      };

      if (bodyRef.current) {
        bodyRef.current.setTranslation(
          { x: seat.standUpPosition[0], y: 0.84, z: seat.standUpPosition[2] },
          true
        );
        bodyRef.current.setLinvel({ x: 0, y: 0, z: 0 }, true);
      }
    }
  }, [posture, camera]);

  useFrame((_state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const store = useCafeStore.getState();

    // 1) Oturma veya Kalkma Pürüzsüz Kamera Lerp Geçişi
    if (
      (store.posture === 'TRANSITIONING_TO_SEAT' || store.posture === 'TRANSITIONING_TO_STAND') &&
      transitionRef.current.active
    ) {
      const tr = transitionRef.current;
      tr.elapsed += delta;
      const t = Math.min(1, tr.elapsed / tr.duration);
      const eased = easeOutCubic(t);

      camera.position.lerpVectors(tr.fromPos, tr.toPos, eased);
      camera.quaternion.slerpQuaternions(tr.fromQuat, tr.toQuat, eased);

      transientMotion.horizontalSpeed = 0;

      if (t >= 1) {
        tr.active = false;
        if (tr.mode === 'sit') {
          store.finishSitTransition();
        } else {
          store.finishStandTransition();
        }
      }
      return;
    }

    // 2) Masada Otururken (Serbest İmleç + Sağ Tıkla Etrafa Bakış)
    if (store.posture === 'SEATED') {
      const look = seatedLookRef.current;
      if (transientMotion.seatedRecenterRequested) {
        look.targetYawOffset = 0;
        look.targetPitchOffset = 0;
        transientMotion.seatedRecenterRequested = false;
      }

      const smooth = 1 - Math.exp(-14 * delta);
      look.yawOffset += (look.targetYawOffset - look.yawOffset) * smooth;
      look.pitchOffset += (look.targetPitchOffset - look.pitchOffset) * smooth;

      yawQuat.current.setFromAxisAngle(yAxis.current, look.yawOffset);
      pitchQuat.current.setFromAxisAngle(xAxis.current, look.pitchOffset);
      offsetQuat.current.copy(look.baseQuat).premultiply(yawQuat.current).multiply(pitchQuat.current);

      // Otururken şaplak yenirse kısa kamera sarsıntısı + baş dönmesi
      if (transientMotion.slapShakeTrauma > 0.001) {
        transientMotion.slapShakeTrauma = Math.max(
          0,
          transientMotion.slapShakeTrauma - delta * 1.65
        );
        const tr = transientMotion.slapShakeTrauma * transientMotion.slapShakeTrauma;
        const nowT = performance.now() * 0.045;
        shakeEuler.current.set(
          Math.sin(nowT * 1.3) * 0.12 * tr,
          Math.cos(nowT * 1.1) * 0.16 * tr,
          Math.sin(nowT * 0.9) * 0.22 * tr,
          'YXZ'
        );
        shakeQuat.current.setFromEuler(shakeEuler.current);
        offsetQuat.current.multiply(shakeQuat.current);
      }

      camera.quaternion.copy(offsetQuat.current);

      if (bodyRef.current) {
        bodyRef.current.setLinvel({ x: 0, y: 0, z: 0 }, true);
      }
      const activeSeat =
        store.activeTable === 'tavla'
          ? store.activeTavlaSeat !== null
            ? TAVLA_SEATS[store.activeTavlaSeat]
            : undefined
          : store.activeSeatIndex !== null
            ? OKEY_SEATS[store.activeSeatIndex]
            : undefined;
      if (activeSeat) {
        transientMotion.position = [activeSeat.chairPosition[0], 0.5, activeSeat.chairPosition[2]];
      }
      tempEuler.current.setFromQuaternion(camera.quaternion, 'YXZ');
      transientMotion.cameraYaw = tempEuler.current.y;
      transientMotion.cameraPitch = tempEuler.current.x;
      transientMotion.actionState =
        transientMotion.sipImpulse > 0.1 ? 'sipping' : 'sitting';
      transientMotion.horizontalSpeed = 0;
      return;
    }

    // 3) Ayakta FPS Hareketi (Rapier Kapsül)
    const body = bodyRef.current;
    if (!body) return;

    const vel = body.linvel();
    const pos = body.translation();

    if (
      store.isPaused ||
      store.scorepadOpen ||
      store.chatInputFocused ||
      useSocialStore.getState().beverageMenuOpen ||
      !store.hasEnteredCafe
    ) {
      body.setLinvel({ x: 0, y: vel.y, z: 0 }, true);
      transientMotion.horizontalSpeed = 0;
      camera.position.set(pos.x, pos.y + EYE_OFFSET_FROM_BODY, pos.z);
      return;
    }

    const keys = keysRef.current;
    const moveForward = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    const moveRight = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    const isSprinting = Boolean(keys.ShiftLeft || keys.ShiftRight);

    camera.getWorldDirection(forwardVec.current);
    forwardVec.current.y = 0;
    if (forwardVec.current.lengthSq() > 0.0001) {
      forwardVec.current.normalize();
    } else {
      forwardVec.current.set(0, 0, -1);
    }
    rightVec.current.crossVectors(forwardVec.current, upVec.current).normalize();

    moveVec.current
      .set(0, 0, 0)
      .addScaledVector(forwardVec.current, moveForward)
      .addScaledVector(rightVec.current, moveRight);

    const maxSpeed = isSprinting
      ? INTERACTION_CONSTANTS.sprintSpeed
      : INTERACTION_CONSTANTS.walkSpeed;

    let targetVx = 0;
    let targetVz = 0;
    if (moveVec.current.lengthSq() > 0) {
      moveVec.current.normalize();
      targetVx = moveVec.current.x * maxSpeed;
      targetVz = moveVec.current.z * maxSpeed;
    }

    const accel = 1 - Math.exp(-15 * delta);
    const nextVx = vel.x + (targetVx - vel.x) * accel;
    const nextVz = vel.z + (targetVz - vel.z) * accel;

    // Zemin ve zıplama kontrolü (alçak mobilya üstünde durmayı da destekler, havada çift zıplamayı engeller)
    if (Math.abs(vel.y) < 0.05) {
      groundedFramesRef.current = Math.min(10, groundedFramesRef.current + 1);
    } else {
      groundedFramesRef.current = 0;
    }
    const isGrounded =
      pos.y <= 0.96 ? Math.abs(vel.y) < 0.09 : groundedFramesRef.current >= 3;
    let nextVy = vel.y;
    if (jumpQueuedRef.current && isGrounded) {
      nextVy = INTERACTION_CONSTANTS.jumpVelocity;
    }
    jumpQueuedRef.current = false;

    body.setLinvel({ x: nextVx, y: nextVy, z: nextVz }, true);

    const horizSpeed = Math.hypot(nextVx, nextVz);
    transientMotion.horizontalSpeed = horizSpeed;
    transientMotion.isSprinting = isSprinting && horizSpeed > 3.6;
    transientMotion.isGrounded = isGrounded;

    // Hafif head-bob yürüyüş hissi + senkronize ahşap zemin ayak sesleri
    let bobY = 0;
    if (horizSpeed > 0.25 && isGrounded) {
      bobPhaseRef.current += delta * (isSprinting ? 13.5 : 9.2);
      bobY = Math.sin(bobPhaseRef.current) * (isSprinting ? 0.032 : 0.02);

      const stepIndex = Math.floor(bobPhaseRef.current / Math.PI);
      if (stepIndex > lastStepIndexRef.current) {
        lastStepIndexRef.current = stepIndex;
        soundManager.play(
          'footstep',
          [pos.x, Math.max(0.04, pos.y - 0.8), pos.z],
          isSprinting ? 0.72 : 0.45
        );
      }
    } else {
      bobPhaseRef.current = 0;
      lastStepIndexRef.current = 0;
    }

    // Şaplak yendiğinde kısa kamera sarsıntısı (screen shake) & hafif baş dönmesi
    let shakeX = 0;
    let shakeY = 0;
    if (transientMotion.slapShakeTrauma > 0.001) {
      transientMotion.slapShakeTrauma = Math.max(0, transientMotion.slapShakeTrauma - delta * 1.65);
      const tr = transientMotion.slapShakeTrauma * transientMotion.slapShakeTrauma;
      const nowT = performance.now() * 0.05;
      shakeX = Math.sin(nowT * 1.4) * 0.065 * tr;
      shakeY = Math.cos(nowT * 1.8) * 0.045 * tr;

      tempEuler.current.setFromQuaternion(camera.quaternion, 'YXZ');
      tempEuler.current.z = Math.sin(nowT * 0.95) * 0.24 * tr;
      camera.quaternion.setFromEuler(tempEuler.current);
    } else {
      tempEuler.current.setFromQuaternion(camera.quaternion, 'YXZ');
      if (Math.abs(tempEuler.current.z) > 0.001) {
        tempEuler.current.z *= Math.max(0, 1 - delta * 12);
        camera.quaternion.setFromEuler(tempEuler.current);
      }
    }

    camera.position.set(pos.x + shakeX, pos.y + EYE_OFFSET_FROM_BODY + bobY + shakeY, pos.z);

    transientMotion.position = [pos.x, Math.max(0, pos.y - 0.82), pos.z];
    tempEuler.current.setFromQuaternion(camera.quaternion, 'YXZ');
    transientMotion.cameraYaw = tempEuler.current.y;
    transientMotion.cameraPitch = tempEuler.current.x;

    const hasHeldItem = useSocialStore.getState().localHeldItem !== null;
    transientMotion.actionState =
      transientMotion.slapSwingImpulse > 0.1
        ? 'slapping'
        : transientMotion.sipImpulse > 0.1
          ? 'sipping'
          : transientMotion.waveImpulse > 0.1
            ? 'waving'
            : horizSpeed > 3.6 && isSprinting
              ? 'running'
              : horizSpeed > 0.2
                ? 'walking'
                : hasHeldItem
                  ? 'holding_item'
                  : 'idle';
  });

  return (
    <>
      <RigidBody
        ref={bodyRef}
        type="dynamic"
        colliders={false}
        mass={1}
        lockRotations
        linearDamping={0}
        angularDamping={1}
        position={[CAFE_PROPS.spawnPoint[0], CAFE_PROPS.spawnPoint[1], CAFE_PROPS.spawnPoint[2]]}
      >
        <CapsuleCollider args={[0.52, 0.3]} friction={0} restitution={0} />
      </RigidBody>
    </>
  );
}
