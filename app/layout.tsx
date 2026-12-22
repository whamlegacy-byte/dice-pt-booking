import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Dice PT Booking",
  description: "Personal training booking website",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
