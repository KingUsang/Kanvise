import localFont from "next/font/local";
import LandingAnalytics from "@/components/landing/LandingAnalytics";
import HomeMotion from "./HomeMotion";
import HomeNav from "./HomeNav";
import HomeBento from "./sections/HomeBento";
import HomeFaq from "./sections/HomeFaq";
import HomeFooter from "./sections/HomeFooter";
import HomeHero from "./sections/HomeHero";
import HomeHow from "./sections/HomeHow";
import HomeJoin from "./sections/HomeJoin";
import HomeStory from "./sections/HomeStory";
import HomeWhy from "./sections/HomeWhy";
import "./home.css";

// The homepage uses the brand typeface (Archivo). It is scoped to .kv-home, so the
// product keeps Poppins. See design/system for the homepage design system.
const archivo = localFont({
  src: "./fonts/Archivo-Variable.woff2",
  weight: "100 900",
  variable: "--font-archivo",
  display: "swap",
});

/**
 * The public homepage. Sections are Server Components, so the page is readable HTML
 * before any JavaScript runs; HomeNav, WaitlistForm and HomeMotion are the only
 * client boundaries.
 */
export default function HomePage() {
  return (
    <div id="kv-home" className={`kv-home ${archivo.variable}`}>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <HomeNav />
      <main id="main">
        <HomeHero />
        <HomeWhy />
        <HomeHow />
        <HomeBento />
        <HomeStory />
        <HomeJoin />
        <HomeFaq />
      </main>
      <HomeFooter />
      <HomeMotion />
      <LandingAnalytics />
    </div>
  );
}
