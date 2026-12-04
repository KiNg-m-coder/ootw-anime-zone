"use client";

import { useEffect, useState } from "react";

export default function AnizoniBootSplash() {
  const [visible, setVisible] = useState(true);
  const [mounted, setMounted] = useState(true);

  useEffect(() => {
    const hide = window.setTimeout(() => setVisible(false), 450);
    const remove = window.setTimeout(() => setMounted(false), 980);
    return () => {
      window.clearTimeout(hide);
      window.clearTimeout(remove);
    };
  }, []);

  if (!mounted) return null;

  return (
    <div className={`anizoni-boot-splash ${visible ? "is-visible" : "is-hiding"}`} aria-hidden="true">
      <div className="anizoni-splash__content">
        <img src="/anizoni-logo.webp" alt="" className="anizoni-splash__logo" />
        <p className="anizoni-splash__message">Entering the Anizoni World...</p>
        <span className="anizoni-splash__loader"><i /><i /><i /></span>
      </div>
    </div>
  );
}
