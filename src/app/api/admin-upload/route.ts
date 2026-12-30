import { v2 as cloudinary } from "cloudinary";
import { hasAdminSession } from "@/lib/admin-session";
import { readBody } from "@/lib/read-body";

const formats = ["jpg", "jpeg", "png", "webp", "gif", "avif", "heic", "heif"];

export async function POST(request: Request) {
  if (!(await hasAdminSession())) {
    return Response.json({ error: "Please sign in again." }, { status: 401 });
  }

  const type = request.headers.get("content-type")?.toLowerCase();
  if (!formats.some((format) => type === `image/${format}`)) {
    return Response.json({ error: "Unsupported image format." }, { status: 415 });
  }

  const image = await readBody(request, 10 * 1024 * 1024);
  if (!image) return Response.json({ error: "Choose an image up to 10 MiB." }, { status: 413 });
  if (!image.length) return Response.json({ error: "The image is empty." }, { status: 400 });

  try {
    // The SDK signs the request using CLOUDINARY_URL. Cloudinary checks the actual format.
    const result = await cloudinary.uploader.upload(image, {
      resource_type: "image",
      allowed_formats: formats,
      overwrite: false,
      timeout: 30000,
    });
    return Response.json({ url: result.secure_url });
  } catch {
    return Response.json({ error: "Image upload failed. Please try again." }, { status: 502 });
  }
}
