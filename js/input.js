const KEY_ACTIONS = Object.freeze({
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'jump',
  KeyW: 'jump',
  ArrowDown: 'slide',
  KeyS: 'slide',
});

/**
 * One gesture = one action. Swipes fire as soon as the dominant axis passes
 * the threshold; the gesture is then locked until the pointer is released.
 */
export class InputController {
  constructor({ element, isEnabled, onAction }) {
    this.element = element;
    this.isEnabled = isEnabled;
    this.onAction = onAction;

    this.activePointerId = null;
    this.startX = 0;
    this.startY = 0;
    this.threshold = 24;
    this.gestureConsumed = false;

    this.onPointerDown = this.onPointerDown.bind(this);
    this.onPointerMove = this.onPointerMove.bind(this);
    this.onPointerEnd = this.onPointerEnd.bind(this);
    this.onKeyDown = this.onKeyDown.bind(this);

    element.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerEnd);
    window.addEventListener('pointercancel', this.onPointerEnd);
    element.addEventListener('lostpointercapture', this.onPointerEnd);
    window.addEventListener('keydown', this.onKeyDown);
  }

  onPointerDown(event) {
    if (!this.isEnabled()) return;
    if (this.activePointerId !== null) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    this.activePointerId = event.pointerId;
    this.startX = event.clientX;
    this.startY = event.clientY;
    this.gestureConsumed = false;
    this.threshold = Math.max(18, Math.min(30, this.element.clientWidth * 0.06));

    try {
      this.element.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic or already-released pointers cannot always be captured.
    }
    if (event.cancelable) event.preventDefault();
  }

  onPointerMove(event) {
    if (event.pointerId !== this.activePointerId || this.gestureConsumed) return;

    const dx = event.clientX - this.startX;
    const dy = event.clientY - this.startY;
    if (dx * dx + dy * dy < this.threshold * this.threshold) return;

    let action;
    if (Math.abs(dx) >= Math.abs(dy)) action = dx < 0 ? 'left' : 'right';
    else action = dy < 0 ? 'jump' : 'slide';

    this.gestureConsumed = true;
    this.onAction(action);
  }

  onPointerEnd(event) {
    if (event.pointerId !== this.activePointerId) return;
    this.cancel();
  }

  onKeyDown(event) {
    if (!this.isEnabled()) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    const action = KEY_ACTIONS[event.code];
    if (!action) return;

    event.preventDefault();
    if (event.repeat) return;
    this.onAction(action);
  }

  cancel() {
    if (this.activePointerId === null) return;
    const pointerId = this.activePointerId;
    this.activePointerId = null;
    this.gestureConsumed = true;
    try {
      if (this.element.hasPointerCapture(pointerId)) {
        this.element.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore capture errors from already-finished pointers.
    }
  }
}
