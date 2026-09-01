"use client";

import { useState } from "react";
import { AVATAR_COLORS } from "@/lib/colors";

/**
 * Avatar colour choice. This colour is the only non-monochrome element in the
 * app, so it is worth picking deliberately.
 */
export default function ColorPicker({
  name = "color",
  defaultValue = AVATAR_COLORS[1],
}: {
  name?: string;
  defaultValue?: string;
}) {
  const [selected, setSelected] = useState(defaultValue);

  return (
    <div>
      <input type="hidden" name={name} value={selected} />
      <div className="flex flex-wrap gap-2">
        {AVATAR_COLORS.map((color) => {
          const isSelected = color.toLowerCase() === selected.toLowerCase();
          return (
            <button
              key={color}
              type="button"
              onClick={() => setSelected(color)}
              aria-label={`Colour ${color}`}
              aria-pressed={isSelected}
              className={`h-8 w-8 rounded-full transition-transform ${
                isSelected
                  ? "scale-110 ring-2 ring-white ring-offset-2 ring-offset-black"
                  : "opacity-70 hover:opacity-100"
              }`}
              style={{ backgroundColor: color }}
            />
          );
        })}
      </div>
    </div>
  );
}
