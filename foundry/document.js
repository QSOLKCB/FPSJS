// SPDX-License-Identifier: Apache-2.0
import {compileScene} from '../modules/hybrid/world.js';
import {LIMITS} from '../modules/hybrid/scene.js';

export class FoundryDocument {
  #undo=[];
  #bytes=0;
  constructor(scene){this.world=compileScene(scene);}
  get scene(){return this.world.scene;}
  get canUndo(){return this.#undo.length>0;}
  replace(candidate){
    const world=compileScene(candidate);
    const previous=JSON.stringify(this.scene);
    const bytes=new TextEncoder().encode(previous).length;
    this.#undo.push({previous,bytes});this.#bytes+=bytes;
    while(this.#undo.length>12||this.#bytes>LIMITS.bytes*2)this.#bytes-=this.#undo.shift().bytes;
    this.world=world;
  }
  edit(change){const draft=structuredClone(this.scene);change(draft);this.replace(draft);}
  undo(){
    const item=this.#undo.at(-1);if(!item)return false;
    const world=compileScene(JSON.parse(item.previous));
    this.#undo.pop();this.#bytes-=item.bytes;this.world=world;return true;
  }
}
