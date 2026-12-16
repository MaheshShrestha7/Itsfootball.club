'use client';

// Google Translate (and some browser add-ons) swap page text for their own nodes, so when React later
// removes or moves the original node it is no longer where React left it and the page crashes with
// "Failed to execute 'removeChild'/'insertBefore' on 'Node'". Skip those moves instead.
// Known workaround from https://github.com/facebook/react/issues/11538
if (typeof window !== 'undefined' && typeof Node === 'function') {
  const removeChild = Node.prototype.removeChild;
  Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (child.parentNode !== this) return child;
    return removeChild.call(this, child) as T;
  };
  const insertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function <T extends Node>(this: Node, node: T, ref: Node | null): T {
    if (ref && ref.parentNode !== this) return node;
    return insertBefore.call(this, node, ref) as T;
  };
}

export default function TranslateGuard() {
  return null;
}
