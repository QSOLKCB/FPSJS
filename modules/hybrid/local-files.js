// SPDX-License-Identifier: Apache-2.0
export function saveFile(name,data,type='application/json'){
  const url=URL.createObjectURL(new Blob([data],{type}));
  const a=document.createElement('a');a.href=url;a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export const PREVIEW_KEY='fpsjs.foundry.preview.v1';
