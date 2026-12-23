"use client";
import { useRouter } from "next/navigation";

export default function DatePicker({ defaultValue }: { defaultValue: string }) {
  const router = useRouter();
  return (
    <input
      className="inp"
      id="register-date"
      type="date"
      name="date"
      defaultValue={defaultValue}
      style={{ width: 190, maxWidth: "100%" }}
      onChange={(e) => {
        const d = e.currentTarget.value;
        if (d) router.push(`/register?date=${d}`);
      }}
    />
  );
}
