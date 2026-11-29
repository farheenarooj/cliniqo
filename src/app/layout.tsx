import type { Metadata } from "next";
import { Instrument_Sans, Newsreader } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const instrumentSans = Instrument_Sans({
  variable: "--font-instrument-sans",
  subsets: ["latin"],
});

const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "City Care Clinic · Book appointment",
  description: "Book, reschedule, or cancel clinic appointments.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${instrumentSans.variable} ${newsreader.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">
        {children}
        <Toaster
          position="top-center"
          toastOptions={{
            className:
              "border border-border bg-card text-foreground shadow-none rounded-md text-sm",
          }}
        />
      </body>
    </html>
  );
}
