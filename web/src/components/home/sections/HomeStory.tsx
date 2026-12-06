import type { CSSProperties } from "react";
import Image from "next/image";

/** Our story, with the team photo. */
export default function HomeStory() {
  return (
    <section className="sec" id="story" aria-labelledby="h-story" style={{ paddingTop: "0" }} data-analytics-section="story">
      <div className="kv-wrap story">
        <div>
          <h2 className="t-head" id="h-story" data-reveal="">We built this because we lived it.</h2>
          <p className="quote" data-reveal="soft" style={{ "--d": "90ms" } as CSSProperties}>Two classes, then silence. Nobody noticed.</p>
          <p data-reveal="soft" style={{ "--d": "150ms" } as CSSProperties}>
            One of us wrote UTME three times. Along the way came an online tutorial. Out of more than 100 students, a handful kept showing up.
          </p>
          <p data-reveal="soft" style={{ "--d": "200ms" } as CSSProperties}>
            We are tutors and builders, in Nigeria. Kanvise exists so a tutor sees the empty seat on day two, not in week ten.
          </p>
        </div>
        <figure className="story__photo" data-reveal="">
          <Image src="/home/team.jpg" alt="The four Kanvise founders in Kanvise T-shirts" width={1800} height={1203} sizes="(min-width: 1200px) 1120px, 100vw" />
        </figure>
      </div>
    </section>
  );
}
