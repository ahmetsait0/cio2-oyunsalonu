'use client';

import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { INTERACTION_CONSTANTS } from '@kafe101/shared';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useSocialStore } from '@/stores/use-social-store';
import { triggerHandInteractPulse } from '@/stores/use-transient-store';
import { interactionRegistry } from './registry';
import type { IInteractable, InteractionContext } from './types';

const CENTER_NDC = new THREE.Vector2(0, 0);

function hasIgnoreRaycastFlag(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.userData?.ignoreRaycast) return true;
    cur = cur.parent;
  }
  return false;
}

/**
 * Kamera merkezinden 2.5 m ileriye Raycast atarak IInteractable hedeflerini algılar
 * ve [E] tuşu ile etkileşimi tetikler.
 */
export function InteractableRaycaster() {
  const { camera, scene } = useThree();
  const raycasterRef = useRef(new THREE.Raycaster());
  const currentTargetRef = useRef<{ item: IInteractable; distance: number } | null>(null);
  const frameCounterRef = useRef(0);

  useFrame(() => {
    const state = useCafeStore.getState();

    // Otururken, duraklatılmışken, adisyon veya içecek menüsü açıkken raycast kapatılır
    if (
      !state.hasEnteredCafe ||
      state.posture !== 'STANDING' ||
      state.isPaused ||
      state.scorepadOpen ||
      useSocialStore.getState().beverageMenuOpen
    ) {
      currentTargetRef.current = null;
      if (state.hoveredPrompt !== null) {
        state.setHoveredPrompt(null);
      }
      return;
    }

    // 2 karede bir raycast (30Hz) - tepki anlık, CPU kullanımı minimal
    frameCounterRef.current += 1;
    if (frameCounterRef.current % 2 !== 0) return;

    const raycaster = raycasterRef.current;
    raycaster.near = 0.1;
    raycaster.far = INTERACTION_CONSTANTS.maxRaycastDistance;
    raycaster.setFromCamera(CENTER_NDC, camera);

    const intersections = raycaster.intersectObjects(scene.children, true);

    let matched: { item: IInteractable; distance: number } | null = null;
    for (const hit of intersections) {
      if (hasIgnoreRaycastFlag(hit.object)) continue;

      const interactable = interactionRegistry.resolveFromObject(hit.object);
      if (interactable) {
        if (hit.distance <= interactable.maxDistance) {
          matched = { item: interactable, distance: hit.distance };
        }
        break;
      }

      // Katı başka bir nesne görüş hattını kesiyorsa arkasındaki objeyi seçme
      const mesh = hit.object as THREE.Mesh;
      const mat = mesh.material;
      const isTransparentHelper =
        !Array.isArray(mat) && mat && 'transparent' in mat && mat.transparent && mat.opacity < 0.45;
      if (!isTransparentHelper) {
        break;
      }
    }

    currentTargetRef.current = matched;

    if (!matched) {
      state.setHoveredPrompt(null);
      return;
    }

    const ctx: InteractionContext = {
      posture: state.posture,
      activeSeatIndex: state.activeSeatIndex,
      heldItem: useSocialStore.getState().localHeldItem,
      distance: matched.distance,
      doorOpen: state.doorOpen,
    };

    const prompt = matched.item.getPrompt(ctx);
    state.setHoveredPrompt(prompt);
  });

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const isPrimary = event.code === 'KeyE';
      const isSecondary = event.code === 'KeyR';
      if (!isPrimary && !isSecondary) return;

      if (
        event.target instanceof HTMLElement &&
        (event.target.tagName === 'INPUT' ||
          event.target.tagName === 'TEXTAREA' ||
          event.target.tagName === 'SELECT' ||
          event.target.isContentEditable)
      ) {
        return;
      }

      const state = useCafeStore.getState();
      if (
        !state.hasEnteredCafe ||
        state.posture !== 'STANDING' ||
        state.isPaused ||
        state.scorepadOpen ||
        useSocialStore.getState().beverageMenuOpen
      ) {
        return;
      }

      const target = currentTargetRef.current;
      if (!target) return;

      const ctx: InteractionContext = {
        posture: state.posture,
        activeSeatIndex: state.activeSeatIndex,
        heldItem: useSocialStore.getState().localHeldItem,
        distance: target.distance,
        doorOpen: state.doorOpen,
      };

      if (isPrimary && target.item.canInteract(ctx)) {
        triggerHandInteractPulse();
        target.item.onInteract(ctx);
      } else if (isSecondary && target.item.onSecondaryInteract && target.item.canInteract(ctx)) {
        triggerHandInteractPulse();
        target.item.onSecondaryInteract(ctx);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return null;
}
