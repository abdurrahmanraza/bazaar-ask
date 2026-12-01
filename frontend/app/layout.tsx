import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BazaarAsk — Ask Your Data for Retail",
  description: "AI-powered retail analytics for BazaarPlus",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full flex flex-col font-sans" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
