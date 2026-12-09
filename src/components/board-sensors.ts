import { PointerSensor, TouchSensor } from "@dnd-kit/core";

function formTarget(target: EventTarget | null): boolean {
  const element = target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
  return Boolean(element?.closest("input, textarea, select, option, button, a, label"));
}

export class BoardPointerSensor extends PointerSensor {
  static activators = [
    {
      eventName: "onPointerDown" as const,
      handler: ({ nativeEvent }: { nativeEvent: PointerEvent }) => {
        if (!nativeEvent.isPrimary || nativeEvent.button !== 0) return false;
        if (formTarget(nativeEvent.target)) return false;
        return true;
      },
    },
  ];
}

export class BoardTouchSensor extends TouchSensor {
  static activators = [
    {
      eventName: "onTouchStart" as const,
      handler: ({ nativeEvent }: { nativeEvent: TouchEvent }) => {
        if (nativeEvent.touches.length > 1) return false;
        if (formTarget(nativeEvent.target)) return false;
        return true;
      },
    },
  ];
}
