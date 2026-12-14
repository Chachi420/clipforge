"use client";

import { useState, useEffect, type ReactNode } from "react";
import Header from "@/components/Header";

/** Time-aware greeting using the viewer's local timezone (not the server's). */
export default function Greeting({
  name,
  isNew,
  subtitle,
  action,
}: {
  name: string;
  /** First visits get a welcome instead. */
  isNew: boolean;
  subtitle: ReactNode;
  action: ReactNode;
}) {
  const [greeting, setGreeting] = useState("Hello");
  useEffect(() => {
    const hour = new Date().getHours();
    setGreeting(hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening");
  }, []);
  return <Header title={`${isNew ? "Welcome" : greeting}, ${name.split(" ")[0]}`} subtitle={subtitle} action={action} />;
}
