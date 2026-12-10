import type * as THREE from 'three';
import type { IInteractable } from './types';

class InteractionRegistryImpl {
  private readonly items = new Map<string, IInteractable>();

  register(item: IInteractable): () => void {
    this.items.set(item.id, item);
    return () => {
      if (this.items.get(item.id) === item) {
        this.items.delete(item.id);
      }
    };
  }

  get(id: string): IInteractable | undefined {
    return this.items.get(id);
  }

  /**
   * Raycast'ten dönen Three.js nesnesinin kendisinde veya üst düğümlerinde
   * `userData.interactableId` etiketini arar.
   */
  resolveFromObject(obj: THREE.Object3D | null): IInteractable | null {
    let cursor: THREE.Object3D | null = obj;
    while (cursor) {
      const id = cursor.userData?.interactableId as string | undefined;
      if (id) {
        return this.items.get(id) ?? null;
      }
      cursor = cursor.parent;
    }
    return null;
  }
}

export const interactionRegistry = new InteractionRegistryImpl();
