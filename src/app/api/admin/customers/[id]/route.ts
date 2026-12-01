import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import prisma from "@/lib/prisma";
import { requireAdmin, logAdminAudit } from "@/lib/auth";
import { isValidId, sanitizeString } from "@/lib/sanitizer";
import { getClientIp } from "@/lib/security";
import { isEmail, normalizePhone } from "@/lib/userAuth";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdmin("customers");
    if (!auth.authorized) return auth.response;
    const admin = auth.admin;

    const { id } = await params;
    if (!isValidId(id)) {
      return NextResponse.json({ error: "Invalid customer ID." }, { status: 400 });
    }
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }
    const { password, name, email, phone } = body as {
      password?: unknown;
      name?: unknown;
      email?: unknown;
      phone?: unknown;
    };

    const existingUser = await prisma.user.findUnique({
      where: { id },
    });

    if (!existingUser) {
      return NextResponse.json({ error: "Customer account not found." }, { status: 404 });
    }

    const updateData: {
      passwordHash?: string;
      name?: string;
      email?: string | null;
      phone?: string | null;
    } = {};
    const auditChanges: string[] = [];
    let shouldRevokeSessions = false;

    // Password validation
    if (password !== undefined && password !== null && password !== "") {
      if (typeof password !== "string" || password.length < 8 || password.length > 128) {
        return NextResponse.json(
          { error: "Password must be between 8 and 128 characters long." },
          { status: 400 }
        );
      }
      updateData.passwordHash = await bcrypt.hash(password, 12);
      auditChanges.push("Password reset");
      shouldRevokeSessions = true;
    }

      if (name !== undefined && name !== null && String(name).trim()) {
        const cleanName = sanitizeString(name, 80);
          if (cleanName && cleanName.length >= 2) {
            updateData.name = cleanName;
            auditChanges.push(`Name changed to "${cleanName}"`);
          } else {
            return NextResponse.json({ error: "Name must be at least 2 characters long." }, { status: 400 });
          }
        }

        if (email !== undefined) {
            if (email === null || email === "") {
              updateData.email = null;
              auditChanges.push(`Email set to "None"`);
            } else if (typeof email !== "string") {
              return NextResponse.json({ error: "Invalid email format." }, { status: 400 });
            } else {
              const cleanEmail = sanitizeString(email, 100).toLowerCase();
              if (!cleanEmail || !isEmail(cleanEmail)) {
                return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
              }
              const dup = await prisma.user.findFirst({
                where: { email: cleanEmail, NOT: { id } },
              });
              if (dup) {
                return NextResponse.json({ error: "This email address is already taken by another account." }, { status: 409 });
              }
              updateData.email = cleanEmail;
              auditChanges.push(`Email set to "${cleanEmail}"`);
            }
          }

          if (phone !== undefined) {
              if (phone === null || phone === "") {
                updateData.phone = null;
                auditChanges.push(`Phone set to "None"`);
              } else if (typeof phone !== "string") {
                return NextResponse.json({ error: "Invalid phone number format." }, { status: 400 });
              } else {
                const cleanPhone = normalizePhone(sanitizeString(phone, 30));
                if (!cleanPhone || cleanPhone.replace(/\D/g, "").length < 8) {
                  return NextResponse.json({ error: "Please enter a valid phone number." }, { status: 400 });
                }
                const dup = await prisma.user.findFirst({
                  where: { phone: cleanPhone, NOT: { id } },
                });
                if (dup) {
                  return NextResponse.json({ error: "This phone number is already taken by another account." }, { status: 409 });
                }
                updateData.phone = cleanPhone;
                auditChanges.push(`Phone set to "${cleanPhone}"`);
              }
            }

            // Prevent leaving customer with neither email nor phone
            const resultingEmail = updateData.email !== undefined ? updateData.email : existingUser.email;
            const resultingPhone = updateData.phone !== undefined ? updateData.phone : existingUser.phone;
            if (!resultingEmail && !resultingPhone) {
              return NextResponse.json(
                { error: "A customer account must retain at least an email address or a phone number." },
                { status: 400 }
              );
            }

            if (Object.keys(updateData).length === 0) {
              return NextResponse.json({ error: "No changes provided." }, { status: 400 });
            }

            const updatedUser = await prisma.user.update({
              where: { id },
              data: updateData,
            });

            // Revoke existing sessions only AFTER validation and DB update succeed
            if (shouldRevokeSessions) {
              await prisma.userSession.deleteMany({
                where: { userId: id },
              }).catch(() => { });
            }

            await logAdminAudit(
              admin.id,
              "CUSTOMER_UPDATED",
                `Admin "${admin.username}" updated customer account "${existingUser.name}" (${existingUser.email || existingUser.phone || id}). Changes: ${auditChanges.join(", ")}.`,
              getClientIp(req)
            );

            return NextResponse.json({
              success: true,
              message: password
                ? `Password for "${existingUser.name}" has been successfully changed.`
                : `Customer account updated successfully.`,
              user: {
                id: updatedUser.id,
                name: updatedUser.name,
                email: updatedUser.email,
                phone: updatedUser.phone,
              },
            });
          } catch (error: unknown) {
            if ((error as { code?: string })?.code === "P2002") {
              return NextResponse.json(
                { error: "This email or phone number is already taken by another account." },
                { status: 409 }
              );
            }
            console.error("Failed to update customer account:", error);
            return NextResponse.json({ error: "Failed to update customer account." }, { status: 500 });
          }
        }

        export async function DELETE(
          req: Request,
          { params }: { params: Promise<{ id: string }> }
        ) {
          try {
            const auth = await requireAdmin("customers");
            if (!auth.authorized) return auth.response;
            const admin = auth.admin;

            const { id } = await params;
            if (!isValidId(id)) {
              return NextResponse.json({ error: "Invalid customer ID." }, { status: 400 });
            }
            const existingUser = await prisma.user.findUnique({
              where: { id },
            });

            if (!existingUser) {
              return NextResponse.json({ error: "Customer account not found." }, { status: 404 });
            }

            // Sessions cascade delete, orders get userId = null
            await prisma.user.delete({
              where: { id },
            });

            await logAdminAudit(
              admin.id,
              "CUSTOMER_DELETED",
                `Customer account for "${existingUser.name}" (${existingUser.email || existingUser.phone || "No contact"}) was deleted by ${admin.username}.`,
              getClientIp(req)
            );

            return NextResponse.json({
              success: true,
              message: `Customer account "${existingUser.name}" deleted successfully.`,
            });
          } catch (error) {
            console.error("Failed to delete customer:", error);
            return NextResponse.json({ error: "Failed to delete customer account." }, { status: 500 });
          }
        }

