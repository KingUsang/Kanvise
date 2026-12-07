import Image from "next/image";
import Link from "next/link";

/** Footer links and the logo animation that plays when it scrolls into view. */
export default function HomeFooter() {
  return (
    <footer className="kv-footer">
      <div className="kv-wrap">
        <div className="kv-footer__top">
          <div>
            <a className="kv-lockup" href="#top" aria-label="Kanvise home">
              <Image src="/home/kanvise-mark-indigo.svg" alt="" width={22} height={28} />
              <span>Kanvise</span>
            </a>
            {" "}
            <p className="kv-footer__line">Run your school. We handle the engine.</p>
          </div>
          <nav className="kv-footer__cols" aria-label="Footer">
            <div>
              <p className="kv-label">Kanvise</p>
              <ul>
                <li>
                  <a href="#how">How it works</a>
                </li>
                <li>
                  <a href="#story">Our story</a>
                </li>
                <li>
                  <a href="#join">Get early access</a>
                </li>
                <li>
                  <Link href="/auth/login">Sign in</Link>
                </li>
              </ul>
            </div>
            <div>
              <p className="kv-label">Legal</p>
              <ul>
                <li>
                  <Link href="/privacy">Privacy policy</Link>
                </li>
                <li>
                  <Link href="/terms">Terms of service</Link>
                </li>
              </ul>
            </div>
            <div>
              <p className="kv-label">We&apos;re building in public</p>
              <ul>
                <li>
                  <a href="https://www.instagram.com/joinkanvise/" rel="noopener" data-track="social_instagram">Instagram</a>
                </li>
                <li>
                  <a href="https://www.linkedin.com/company/kanvise" rel="noopener" data-track="social_linkedin">LinkedIn</a>
                </li>
              </ul>
            </div>
          </nav>
        </div>
        <div className="kv-footer__sign">
          <video className="kv-footer__video" id="foot-logo" src="/home/kanvise-logo-reveal.mp4" muted playsInline preload="auto" disablePictureInPicture aria-hidden="true" />
        </div>
        <div className="kv-footer__base">
          <span>© 2026 Kanvise. Built in Nigeria.</span>
          <a href="mailto:info@kanvise.com">info@kanvise.com</a>
        </div>
      </div>
    </footer>
  );
}
