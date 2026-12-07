"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

/** Top bar: transparent over the hero glow, white once you scroll, full-screen menu on phones. */
export default function HomeNav() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      menuButton.current?.focus();
    };
    const mq = window.matchMedia("(min-width: 768px)");
    const onDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    mq.addEventListener?.("change", onDesktop);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
      mq.removeEventListener?.("change", onDesktop);
    };
  }, [open]);

  const close = () => setOpen(false);

  return (
    <>
      <header className={`kv-nav${open || scrolled ? " is-stuck" : ""}`} id="nav">
        <div className="kv-nav__inner">
          <a className="kv-lockup kv-lockup--nav" href="#top" aria-label="Kanvise home">
            <Image src="/home/kanvise-mark-indigo.svg" alt="" width={22} height={28} priority />
            <span>Kanvise</span>
          </a>
          <ul className="kv-nav__links">
            <li>
              <a href="#how" data-track="nav_how">How it works</a>
            </li>
            <li>
              <a href="#story">Our story</a>
            </li>
            <li>
              <a href="#faq">FAQs</a>
            </li>
            <li>
              <Link href="/auth/login" data-track="nav_signin">Sign in</Link>
            </li>
          </ul>
          <a className="kv-btn kv-btn--small btn-dark" href="#join" data-track="nav_cta">
            Get early access
          </a>
          <button
            ref={menuButton}
            className="kv-nav__menu"
            type="button"
            aria-expanded={open}
            aria-controls="menu"
            aria-label="Menu"
            onClick={() => setOpen((value) => !value)}
          >
            <svg className="bars" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
              <line x1="4" x2="20" y1="8" y2="8" />
              <line x1="4" x2="20" y1="16" y2="16" />
            </svg>
            <svg className="x" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>
      </header>
      <nav className="menu-sheet" id="menu" aria-label="Menu" hidden={!open}>
        <a href="#how" onClick={close}>How it works</a>
        <a href="#story" onClick={close}>Our story</a>
        <a href="#faq" onClick={close}>FAQs</a>
        <Link href="/auth/login" data-track="menu_signin" onClick={close}>Sign in</Link>
        <a className="kv-btn btn-dark" href="#join" data-track="menu_cta" onClick={close}>
          Get early access
        </a>
      </nav>
    </>
  );
}
