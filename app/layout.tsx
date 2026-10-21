import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "FORM — Your personal fitting studio",
  description:
    "A private, camera-guided tailoring studio. Four capture views, 12 focused measurements, and guided tape confirmation.",
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
