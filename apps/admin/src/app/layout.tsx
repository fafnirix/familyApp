import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Rodina – správa",
  description: "Administrácia rodinnej aplikácie",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="sk" className="h-full antialiased">
      <body className="min-h-full bg-background text-foreground">{children}</body>
    </html>
  );
}
