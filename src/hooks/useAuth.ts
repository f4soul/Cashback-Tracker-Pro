import { useState, useEffect } from "react";
import { onAuthStateChanged, User as FirebaseUser } from "firebase/auth";
import { auth, getRedirectResult } from "../firebase";
import { PlaceholderUser } from "../types";

const PHOTO_DATA_KEY = "cashback_cached_photo_data";
const PHOTO_SOURCE_KEY = "cashback_cached_photo_source";
const MAX_INLINE_BLOB_BYTES = 32 * 1024;
const AVATAR_CANVAS_SIZE = 96;

// Модульная дедупликация фоновых загрузок аватара при нескольких вызовах useAuth()
const inFlightAvatarLoads = new Map<string, Promise<string | null>>();

function readCachedAvatarData(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const data = localStorage.getItem(PHOTO_DATA_KEY);
    return data && data.startsWith("data:image/") ? data : null;
  } catch {
    return null;
  }
}

function saveCachedAvatarData(sourceUrl: string, dataUrl: string): void {
  try {
    localStorage.setItem(PHOTO_DATA_KEY, dataUrl);
    localStorage.setItem(PHOTO_SOURCE_KEY, sourceUrl);
  } catch {
    // Игнорируем переполнение localStorage — приложение продолжит использовать внешний URL
  }
}

function clearCachedAvatarData(): void {
  try {
    localStorage.removeItem(PHOTO_DATA_KEY);
    localStorage.removeItem(PHOTO_SOURCE_KEY);
  } catch {
    // ignore
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Failed to read avatar blob"));
      }
    };
    reader.onerror = () => reject(reader.error || new Error("FileReader error"));
    reader.readAsDataURL(blob);
  });
}

function imageToResizedDataUrl(src: string, useCors: boolean): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (useCors) {
      img.crossOrigin = "anonymous";
    }
    img.referrerPolicy = "no-referrer";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = AVATAR_CANVAS_SIZE;
        canvas.height = AVATAR_CANVAS_SIZE;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas context unavailable"));
          return;
        }
        ctx.drawImage(img, 0, 0, AVATAR_CANVAS_SIZE, AVATAR_CANVAS_SIZE);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error("Avatar image load failed"));
    img.src = src;
  });
}

function cacheAvatarAsDataUrl(photoUrl: string): Promise<string | null> {
  if (typeof window === "undefined" || !photoUrl) {
    return Promise.resolve(null);
  }

  try {
    const cachedSource = localStorage.getItem(PHOTO_SOURCE_KEY);
    const cachedData = readCachedAvatarData();
    if (cachedSource === photoUrl && cachedData) {
      return Promise.resolve(cachedData);
    }
  } catch {
    // ignore
  }

  const existing = inFlightAvatarLoads.get(photoUrl);
  if (existing) return existing;

  const task = (async (): Promise<string | null> => {
    try {
      const response = await fetch(photoUrl, {
        mode: "cors",
        referrerPolicy: "no-referrer",
      });
      if (response.ok) {
        const blob = await response.blob();
        if (blob.type.startsWith("image/")) {
          let dataUrl: string;
          if (blob.size <= MAX_INLINE_BLOB_BYTES) {
            dataUrl = await blobToDataUrl(blob);
          } else {
            const objectUrl = URL.createObjectURL(blob);
            try {
              dataUrl = await imageToResizedDataUrl(objectUrl, false);
            } finally {
              URL.revokeObjectURL(objectUrl);
            }
          }
          saveCachedAvatarData(photoUrl, dataUrl);
          return dataUrl;
        }
      }
    } catch {
      // Fallback ниже через Image + Canvas (если fetch заблокирован политикой)
    }

    try {
      const dataUrl = await imageToResizedDataUrl(photoUrl, true);
      saveCachedAvatarData(photoUrl, dataUrl);
      return dataUrl;
    } catch {
      return null;
    }
  })().finally(() => {
    inFlightAvatarLoads.delete(photoUrl);
  });

  inFlightAvatarLoads.set(photoUrl, task);
  return task;
}

export function useAuth() {
  const [user, setUser] = useState<FirebaseUser | PlaceholderUser | null>(
    () => {
      const lastKnown = localStorage.getItem("cashback_last_known_user");
      if (lastKnown === "true") {
        return {
          uid: localStorage.getItem("cashback_cached_uid") || "cached",
          displayName:
            localStorage.getItem("cashback_cached_name") || "Пользователь",
          email: localStorage.getItem("cashback_cached_email") || "",
          photoURL: localStorage.getItem("cashback_cached_photo") || null,
          isPlaceholder: true,
        };
      }
      return null;
    },
  );

  const [avatarDataUrl, setAvatarDataUrl] = useState<string | null>(() => {
    if (localStorage.getItem("cashback_last_known_user") !== "true") {
      return null;
    }
    return readCachedAvatarData();
  });

  const [isAuthReady, setIsAuthReady] = useState(false);

  // Check redirect result on mount & subscribe to auth state
  useEffect(() => {
    let isMounted = true;

    getRedirectResult(auth).catch((err) => {
      if (err?.code !== "auth/credential-already-in-use") {
        console.warn("Redirect auth result:", err);
      }
    });

    const unsubscribe = onAuthStateChanged(auth, (u) => {
      if (u) {
        setUser(u);
        localStorage.setItem("cashback_last_known_user", "true");
        localStorage.setItem("cashback_cached_uid", u.uid);
        localStorage.setItem(
          "cashback_cached_name",
          u.displayName || "Пользователь",
        );
        localStorage.setItem("cashback_cached_email", u.email || "");
        localStorage.setItem("cashback_cached_photo", u.photoURL || "");

        if (u.photoURL) {
          cacheAvatarAsDataUrl(u.photoURL).then((dataUrl) => {
            if (isMounted && dataUrl) {
              setAvatarDataUrl(dataUrl);
            }
          });
        } else {
          clearCachedAvatarData();
          setAvatarDataUrl(null);
        }
      } else {
        setUser(null);
        setAvatarDataUrl(null);
        localStorage.removeItem("cashback_last_known_user");
        localStorage.removeItem("cashback_cached_uid");
        localStorage.removeItem("cashback_cached_name");
        localStorage.removeItem("cashback_cached_email");
        localStorage.removeItem("cashback_cached_photo");
        clearCachedAvatarData();
      }
      setIsAuthReady(true);
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  const avatarUrl = user ? avatarDataUrl || user.photoURL || null : null;

  return {
    user,
    avatarUrl,
    setUser,
    isAuthReady,
  };
}
