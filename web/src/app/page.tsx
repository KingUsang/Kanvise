import type { Metadata } from "next";
import HomePage from "@/components/home/HomePage";

export const metadata: Metadata = {
  title: "Kanvise: your tutoring, in one place",
  description:
    "Kanvise puts your lessons, students, homework and attendance in one private workspace, and shows you which student needs you this week.",
  openGraph: {
    title: "Kanvise: your tutoring, in one place",
    description: "Lessons, students, homework and attendance in one private workspace. Get early access.",
  },
};

export default function Home() {
  return <HomePage />;
}
