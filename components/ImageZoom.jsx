"use client";

import { useEffect, useState } from "react";
import { CloseIcon, ChevronRight } from "./Icons";

export default function ImageZoom({ images = [], index = 0, caption = "", onClose }) {
  const [current, setCurrent] = useState(index);

  useEffect(() => {
    document.body.classList.add("modal-open");
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight" && current < images.length - 1) setCurrent((c) => c + 1);
      if (e.key === "ArrowLeft" && current > 0) setCurrent((c) => c - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.classList.remove("modal-open");
      window.removeEventListener("keydown", onKey);
    };
  }, [current, images.length, onClose]);

  if (!images.length) return null;

  return (
    <div className="zoom-overlay open" onClick={onClose} role="dialog" aria-modal="true" aria-label="Image preview">
      <button className="zoom-close" onClick={onClose} aria-label="Close preview">
        <CloseIcon size={18} />
      </button>
      <div className="zoom-body" onClick={(e) => e.stopPropagation()}>
        <img src={images[current]} alt={`${caption || "Image"} ${current + 1} of ${images.length}`} />
        {images.length > 1 && (
          <div className="zoom-controls">
            <button onClick={() => setCurrent((c) => Math.max(0, c - 1))} disabled={current === 0} aria-label="Previous image">‹</button>
            <span>{current + 1} / {images.length}</span>
            <button onClick={() => setCurrent((c) => Math.min(images.length - 1, c + 1))} disabled={current === images.length - 1} aria-label="Next image">
              <ChevronRight size={16} />
            </button>
          </div>
        )}
        {caption && <div className="zoom-caption">{caption}</div>}
      </div>
    </div>
  );
}
