import { ImageResponse } from "next/og";
import { getBrand } from "@/lib/brand";

export const dynamic = "force-dynamic";

export const size = { width: 32, height: 32 };
export const contentType = "image/png";

export default function Icon() {
  const { accent, initial } = getBrand();
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: accent,
          borderRadius: 8,
          color: "#f7fafc",
          fontSize: 20,
          fontWeight: 700,
        }}
      >
        {initial}
      </div>
    ),
    { ...size },
  );
}
