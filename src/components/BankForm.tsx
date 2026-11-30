import { DEFAULT_BANK_LOGO } from "../assets/bankLogos";
import React, {
  useState,
  useRef,
  useEffect,
  useCallback,
  useMemo,
  memo,
} from "react";
import { Bank, CashbackEntry, CategoryItem, LogoShape } from "../types";
import { BANKS, COMMON_CATEGORIES } from "../constants";
import { BankLogo } from "./BankLogo";
import {
  Plus,
  Search,
  Upload,
  X,
  Crop,
  ChevronDown,
  Check,
  Landmark,
} from "lucide-react";
import { clsx } from "clsx";
import { motion, AnimatePresence } from "motion/react";
import Cropper from "react-easy-crop";
import { getCroppedImg } from "../utils/cropImage";
import { ConfirmModal } from "./ui/ConfirmModal";
import { useModalScroll } from "../hooks/useModalScroll";
import { sortCategoriesAsc, sortCategoriesCustom } from "../utils/sorting";
import {
  pluralize,
  normalizePercentInput,
  formatPercentValue,
} from "../utils/format";

export interface BankFormProps {
  initialEntry?: CashbackEntry;
  customBanks: Bank[];
  customCategories: string[];
  onSave: (entry: Omit<CashbackEntry, "id">) => void;
  onAddCustomBank: (bank: Bank) => void;
  onDeleteCustomBank: (id: string) => void;
  onAddCustomCategory: (category: string) => void;
  onDeleteCustomCategory: (category: string) => void;
  globalLogoShape: LogoShape;
}

interface Area {
  width: number;
  height: number;
  x: number;
  y: number;
}

const QUICK_PERCENTS = ["1", "2", "3", "5", "7", "10", "15"] as const;

export const BankForm: React.FC<BankFormProps> = memo(
  ({
    initialEntry,
    customBanks,
    customCategories,
    onSave,
    onAddCustomBank,
    onDeleteCustomBank,
    onAddCustomCategory,
    onDeleteCustomCategory,
    globalLogoShape,
  }) => {
    const initialCategories = useMemo(
      () =>
        sortCategoriesAsc(
          (initialEntry?.categories || []).map((c) =>
            typeof c === "string"
              ? { name: c, percent: "" }
              : { name: c.name, percent: formatPercentValue(c.percent) },
          ),
        ) as CategoryItem[],
      [initialEntry?.categories],
    );

    const [selectedBankId, setSelectedBankId] = useState<string>(
      initialEntry?.bankId || "",
    );
    const [isBankPickerOpen, setIsBankPickerOpen] = useState<boolean>(false);
    const [customBankName, setCustomBankName] = useState<string>(
      initialEntry?.customBankName || "",
    );
    const [selectedCategories, setSelectedCategories] =
      useState<CategoryItem[]>(initialCategories);
    const [activeCategoryName, setActiveCategoryName] = useState<string | null>(
      initialCategories.length > 0
        ? initialCategories[initialCategories.length - 1].name
        : null,
    );
    const [searchQuery, setSearchQuery] = useState("");
    const [categorySearchQuery, setCategorySearchQuery] = useState("");
    const [customLogo, setCustomLogo] = useState<string | undefined>(
      initialEntry?.customLogo,
    );
    const fileInputRef = useRef<HTMLInputElement>(null);
    const bankDropdownRef = useRef<HTMLDivElement>(null);
    const categorySearchInputRef = useRef<HTMLInputElement>(null);
    const selectedTraySectionRef = useRef<HTMLDivElement>(null);
    const selectedListContainerRef = useRef<HTMLDivElement>(null);
    const selectedRowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
    const pendingScrollCategoryRef = useRef<string | null>(null);

    // Confirm Modal state
    const [bankToDelete, setBankToDelete] = useState<string | null>(null);
    const [categoryToDelete, setCategoryToDelete] = useState<string | null>(
      null,
    );

    // Cropper states
    const [showCropper, setShowCropper] = useState(false);
    const [imageSrc, setImageSrc] = useState<string | null>(null);
    const [crop, setCrop] = useState({ x: 0, y: 0 });
    const [zoom, setZoom] = useState(1);
    const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(
      null,
    );

    const {
      isScrolledDown,
      setScrollBadgeCount,
      scrollContainerRef,
      isScrollingToTopRef,
    } = useModalScroll();

    useEffect(() => {
      setScrollBadgeCount(selectedCategories.length);
    }, [selectedCategories.length, setScrollBadgeCount]);

    // Фиксация высоты блока «Выбранные», пока он полностью скрыт выше видимой области шторки:
    // при любых добавлениях/снятиях категорий (1↔2↔3↔4↔5) внизу каталога высота выше сетки
    // не меняется ни на субпиксель, полностью исключая 1px-сдвиги на дробных DPI.
    useEffect(() => {
      const trayEl = selectedTraySectionRef.current;
      const scrollEl = scrollContainerRef.current;
      if (!trayEl || !scrollEl) return;

      let lockedHeight: number | null = null;
      let prevHeight = trayEl.getBoundingClientRect().height;
      let lastScrollTop = scrollEl.scrollTop;

      const syncLockState = () => {
        const scrollRect = scrollEl.getBoundingClientRect();
        const trayRect = trayEl.getBoundingClientRect();

        if (lockedHeight === null) {
          if (scrollEl.scrollTop > 20 && trayRect.bottom <= scrollRect.top) {
            lockedHeight = trayRect.height;
            trayEl.style.height = `${lockedHeight}px`;
            trayEl.style.overflow = "hidden";
          } else if (Math.abs(trayRect.height - prevHeight) < 0.05) {
            lastScrollTop = scrollEl.scrollTop;
          }
        } else {
          if (
            trayRect.bottom >= scrollRect.top - 8 ||
            scrollEl.scrollTop <= 20
          ) {
            const prevLocked = lockedHeight;
            lockedHeight = null;
            trayEl.style.height = "";
            trayEl.style.overflow = "";

            const naturalHeight = trayEl.getBoundingClientRect().height;
            prevHeight = naturalHeight;
            const delta = naturalHeight - prevLocked;
            if (
              !isScrollingToTopRef.current &&
              Math.abs(delta) > 0.25 &&
              scrollEl.scrollTop > 0
            ) {
              scrollEl.scrollTop = Math.max(0, scrollEl.scrollTop + delta);
            }
            lastScrollTop = scrollEl.scrollTop;
          }
        }
      };

      const observer = new ResizeObserver(() => {
        if (lockedHeight !== null) return;

        const nextHeight = trayEl.getBoundingClientRect().height;
        const delta = nextHeight - prevHeight;
        prevHeight = nextHeight;

        if (Math.abs(delta) < 0.25) return;

        if (lastScrollTop > 20) {
          const trayRect = trayEl.getBoundingClientRect();
          const scrollRect = scrollEl.getBoundingClientRect();
          if (trayRect.top < scrollRect.top) {
            scrollEl.scrollTop = Math.max(0, lastScrollTop + delta);
            lastScrollTop = scrollEl.scrollTop;
          }
        }
      });

      syncLockState();
      scrollEl.addEventListener("scroll", syncLockState, { passive: true });
      observer.observe(trayEl);

      return () => {
        scrollEl.removeEventListener("scroll", syncLockState);
        observer.disconnect();
        trayEl.style.height = "";
        trayEl.style.overflow = "";
      };
    }, [scrollContainerRef, isScrollingToTopRef, showCropper]);

    // Закрытие выпадающего списка банков по клику вне области
    useEffect(() => {
      if (!isBankPickerOpen || bankToDelete) return;

      const handlePointerDown = (e: PointerEvent) => {
        if (
          bankDropdownRef.current &&
          !bankDropdownRef.current.contains(e.target as Node)
        ) {
          setIsBankPickerOpen(false);
        }
      };

      document.addEventListener("pointerdown", handlePointerDown);
      return () =>
        document.removeEventListener("pointerdown", handlePointerDown);
    }, [isBankPickerOpen, bankToDelete]);

    const allBanks = useMemo(() => [...BANKS, ...customBanks], [customBanks]);
    const filteredBanks = useMemo(
      () =>
        allBanks.filter((b) =>
          b.name.toLowerCase().includes(searchQuery.toLowerCase()),
        ),
      [allBanks, searchQuery],
    );

    const baseCategorySet = useMemo(() => new Set(COMMON_CATEGORIES), []);

    const allCategories = useMemo(() => {
      const unique = new Set([...COMMON_CATEGORIES, ...customCategories]);
      return sortCategoriesCustom(Array.from(unique)) as string[];
    }, [customCategories]);

    const filteredCategories = useMemo(
      () =>
        allCategories.filter((c) =>
          c.toLowerCase().includes(categorySearchQuery.toLowerCase()),
        ),
      [allCategories, categorySearchQuery],
    );

    const selectedCategoryMap = useMemo(
      () => new Map(selectedCategories.map((c) => [c.name, c])),
      [selectedCategories],
    );

    const isCustomBank = selectedBankId === "custom";

    const currentBank = useMemo(() => {
      if (isCustomBank && customBankName) {
        return {
          id: "custom",
          name: customBankName,
          color: "#64748b",
          logoText: customBankName.charAt(0).toUpperCase(),
          logoUrl: DEFAULT_BANK_LOGO,
        };
      }
      return allBanks.find((b) => b.id === selectedBankId);
    }, [selectedBankId, customBankName, allBanks, isCustomBank]);

    const resolvedActiveCategoryName = useMemo(() => {
      if (
        activeCategoryName &&
        selectedCategoryMap.has(activeCategoryName)
      ) {
        return activeCategoryName;
      }
      return selectedCategories.length > 0
        ? selectedCategories[selectedCategories.length - 1].name
        : null;
    }, [activeCategoryName, selectedCategoryMap, selectedCategories]);

    const activeCategoryObj = useMemo(
      () =>
        resolvedActiveCategoryName
          ? selectedCategoryMap.get(resolvedActiveCategoryName)
          : undefined,
      [resolvedActiveCategoryName, selectedCategoryMap],
    );

    const toggleCategory = useCallback((catName: string) => {
      setSelectedCategories((prev) => {
        const exists = prev.some((c) => c.name === catName);
        if (exists) {
          const next = prev.filter((c) => c.name !== catName);
          setActiveCategoryName((currActive) =>
            currActive === catName
              ? next.length > 0
                ? next[next.length - 1].name
                : null
              : currActive,
          );
          return next;
        } else {
          pendingScrollCategoryRef.current = catName;
          setActiveCategoryName(catName);
          return [...prev, { name: catName, percent: "" }];
        }
      });
    }, []);

    // Изолированная прокрутка только внутреннего контейнера «Выбранные» (без scrollIntoView,
    // который прокручивал всю родительскую модальную шторку в самый верх при выборе категорий внизу)
    useEffect(() => {
      const targetName = pendingScrollCategoryRef.current;
      if (!targetName) return;

      const container = selectedListContainerRef.current;
      const rowEl = selectedRowRefs.current.get(targetName);
      pendingScrollCategoryRef.current = null;

      if (container && rowEl) {
        requestAnimationFrame(() => {
          const containerRect = container.getBoundingClientRect();
          const rowRect = rowEl.getBoundingClientRect();
          if (rowRect.bottom > containerRect.bottom) {
            container.scrollTo({
              top:
                container.scrollTop +
                (rowRect.bottom - containerRect.bottom) +
                4,
              behavior: "smooth",
            });
          } else if (rowRect.top < containerRect.top) {
            container.scrollTo({
              top:
                container.scrollTop - (containerRect.top - rowRect.top) - 4,
              behavior: "smooth",
            });
          }
        });
      }
    }, [selectedCategories]);

    const updateCategoryPercent = useCallback(
      (catName: string, percent: string) => {
        const normalized = normalizePercentInput(percent);
        setSelectedCategories((prev) =>
          prev.map((c) =>
            c.name === catName ? { ...c, percent: normalized } : c,
          ),
        );
      },
      [],
    );

    const handleApplyQuickPercent = useCallback(
      (val: string) => {
        const targetName =
          resolvedActiveCategoryName ||
          (selectedCategories.length > 0
            ? selectedCategories[selectedCategories.length - 1].name
            : null);
        if (!targetName) return;

        setActiveCategoryName(targetName);
        setSelectedCategories((prev) =>
          prev.map((c) => {
            if (c.name !== targetName) return c;
            const nextPercent = c.percent.trim() === val ? "" : val;
            return { ...c, percent: nextPercent };
          }),
        );
      },
      [resolvedActiveCategoryName, selectedCategories],
    );

    const trimmedCategoryQuery = categorySearchQuery.trim();
    const canCreateFromQuery = useMemo(() => {
      if (!trimmedCategoryQuery) return false;
      const lower = trimmedCategoryQuery.toLowerCase();
      return !allCategories.some((c) => c.toLowerCase() === lower);
    }, [trimmedCategoryQuery, allCategories]);

    const handleCreateCategoryFromSearch = useCallback(
      (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        const name = categorySearchQuery.trim();
        if (!name) {
          categorySearchInputRef.current?.focus();
          return;
        }

        const existing = allCategories.find(
          (c) => c.toLowerCase() === name.toLowerCase(),
        );
        const resolvedName = existing || name;

        pendingScrollCategoryRef.current = resolvedName;
        setSelectedCategories((prev) => {
          if (prev.some((c) => c.name === resolvedName)) return prev;
          return [...prev, { name: resolvedName, percent: "" }];
        });
        setActiveCategoryName(resolvedName);

        if (!existing) {
          onAddCustomCategory(resolvedName);
        }
        setCategorySearchQuery("");
      },
      [categorySearchQuery, allCategories, onAddCustomCategory],
    );

    const handleLogoUpload = useCallback(
      (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
          const reader = new FileReader();
          reader.onloadend = () => {
            setImageSrc(reader.result as string);
            setShowCropper(true);
          };
          reader.readAsDataURL(file);
        }
        if (fileInputRef.current) {
          fileInputRef.current.value = "";
        }
      },
      [],
    );

    const onCropComplete = useCallback(
      (_croppedArea: Area, croppedPixels: Area) => {
        setCroppedAreaPixels(croppedPixels);
      },
      [],
    );

    const handleCropSave = useCallback(async () => {
      try {
        if (imageSrc && croppedAreaPixels) {
          const croppedImage = await getCroppedImg(imageSrc, croppedAreaPixels);
          setCustomLogo(croppedImage);
          setShowCropper(false);
          setImageSrc(null);
        }
      } catch (e) {
        console.error(e);
      }
    }, [imageSrc, croppedAreaPixels]);

    const handleSave = useCallback(() => {
      if (!selectedBankId) return;

      const normalizedCategories = selectedCategories.map((c) => ({
        ...c,
        percent: formatPercentValue(c.percent),
      }));
      const sortedCategories = sortCategoriesAsc(
        normalizedCategories,
      ) as CategoryItem[];

      if (isCustomBank && customBankName) {
        const newBankId = `custom_${Date.now()}`;
        const bankColor = "#64748b";
        const logoTxt = customBankName.charAt(0).toUpperCase();

        onAddCustomBank({
          id: newBankId,
          name: customBankName,
          color: bankColor,
          logoText: logoTxt,
          logoUrl: DEFAULT_BANK_LOGO,
        });
        onSave({
          bankId: newBankId,
          customBankName,
          customBankColor: bankColor,
          customBankLogoText: logoTxt,
          customLogo,
          categories: sortedCategories,
        });
      } else {
        const activeBank = allBanks.find((b) => b.id === selectedBankId);
        onSave({
          bankId: selectedBankId,
          customBankName: activeBank?.name,
          customBankColor: activeBank?.color,
          customBankLogoText: activeBank?.logoText,
          customLogo: customLogo || activeBank?.logoUrl,
          categories: sortedCategories,
        });
      }
    }, [
      selectedBankId,
      isCustomBank,
      customBankName,
      onAddCustomBank,
      onSave,
      customLogo,
      selectedCategories,
      allBanks,
    ]);

    const shapeClassesMedium = {
      circle: "w-9 h-9 rounded-full",
      square: "w-9 h-9 rounded-[22%]",
      rectangle: "w-9 h-12 rounded-[15%]",
    };

    if (showCropper && imageSrc) {
      return (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Обрезать логотип
            </h3>
            <button
              type="button"
              onClick={() => setShowCropper(false)}
              className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="relative w-full h-64 bg-[var(--fill)] rounded-control overflow-hidden">
            <Cropper
              image={imageSrc}
              crop={crop}
              zoom={zoom}
              aspect={globalLogoShape === "rectangle" ? 10 / 14 : 1}
              cropShape={globalLogoShape === "circle" ? "round" : "rect"}
              showGrid={true}
              restrictPosition={false}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={onCropComplete}
              style={{
                containerStyle: { backgroundColor: "transparent" },
              }}
            />
          </div>
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <span className="text-xs text-[var(--text-secondary)]">
                Масштаб
              </span>
              <input
                type="range"
                value={zoom}
                min={0.1}
                max={3}
                step={0.1}
                aria-labelledby="Zoom"
                onChange={(e) => setZoom(Number(e.target.value))}
                className="flex-1 h-1 bg-[var(--fill)] rounded-control appearance-none cursor-pointer accent-[var(--accent-color)]"
              />
            </div>
            <button
              type="button"
              onClick={() => setCrop({ x: 0, y: 0 })}
              className="w-full py-2 text-sm font-medium text-[var(--accent-color)] bg-[var(--percent-bg)]/50 hover:bg-[var(--percent-bg)] rounded-control transition-colors cursor-pointer"
            >
              Центрировать
            </button>
          </div>
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowCropper(false)}
              className="flex-1 px-4 py-2.5 rounded-control font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--fill)] hover:bg-[var(--fill-hover)] transition-colors cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={handleCropSave}
              className="flex-1 px-4 py-2.5 rounded-control font-medium text-white bg-[var(--accent-color)] hover:opacity-90 transition-colors shadow-sm shadow-[var(--accent-color)]/20 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Crop className="w-4 h-4" />
              Сохранить
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="flex flex-col gap-3.5 flex-1">
        {/* Блок 1: Компактный выпадающий селектор банка (фиксированная высота предотвращает скачок при выборе банка) */}
        <div ref={bankDropdownRef} className="relative z-30 [overflow-anchor:none]">
          {selectedBankId && currentBank ? (
            <div
              onClick={() => setIsBankPickerOpen((prev) => !prev)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setIsBankPickerOpen((prev) => !prev);
                }
              }}
              className={clsx(
                "w-full flex items-center justify-between gap-3 px-3 rounded-control border transition-[border-color,background-color,box-shadow] cursor-pointer group/trigger",
                globalLogoShape === "rectangle" ? "h-[72px]" : "h-[62px]",
                isBankPickerOpen
                  ? "bg-[var(--fill-hover)] border-[var(--accent-color)] ring-2 ring-[var(--accent-color)]/20"
                  : "bg-[var(--fill)] hover:bg-[var(--fill-hover)] border-[var(--border-hairline)] hover:border-[var(--accent-color)]/40",
              )}
            >
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    fileInputRef.current?.click();
                  }}
                  className="relative group/logo cursor-pointer shrink-0 flex items-center justify-center"
                  title="Изменить логотип"
                >
                  <BankLogo
                    bank={currentBank}
                    customLogo={customLogo}
                    logoShape={globalLogoShape}
                    size="md"
                  />
                  <div
                    className={clsx(
                      "absolute inset-0 bg-black/45 flex items-center justify-center opacity-0 group-hover/logo:opacity-100 transition-opacity",
                      shapeClassesMedium[globalLogoShape],
                    )}
                  >
                    <Upload className="w-4 h-4 text-white" />
                  </div>
                </button>
                <div className="min-w-0 flex flex-col justify-center gap-1">
                  <span className="font-bold text-[14px] text-[var(--text-primary)] block truncate tracking-tight leading-tight">
                    {currentBank.name}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      fileInputRef.current?.click();
                    }}
                    className="text-[11px] font-semibold leading-tight text-[var(--accent-color)] hover:underline cursor-pointer inline-flex items-center gap-1 w-fit"
                  >
                    <Upload className="w-3 h-3 shrink-0" />
                    <span>Изменить логотип</span>
                  </button>
                  <input
                    type="file"
                    ref={fileInputRef}
                    className="hidden"
                    accept="image/*"
                    onChange={handleLogoUpload}
                  />
                </div>
              </div>

              <div
                className="flex items-center gap-2 shrink-0"
                title="Сменить банк"
              >
                <div className="flex -space-x-2">
                  {BANKS.filter((b) => b.id !== selectedBankId)
                    .slice(0, 3)
                    .map((b) => (
                      <div
                        key={b.id}
                        className="w-6 h-6 rounded-full bg-white dark:bg-[var(--surface-2)] ring-2 ring-white dark:ring-[var(--surface-2)] border border-[var(--border-hairline)] flex items-center justify-center overflow-hidden shadow-xs"
                      >
                        {b.logoUrl ? (
                          <img
                            src={b.logoUrl}
                            alt=""
                            aria-hidden="true"
                            className="w-3.5 h-3.5 object-contain select-none"
                          />
                        ) : (
                          <span className="text-[9px] font-black text-[var(--text-secondary)]">
                            {b.logoText}
                          </span>
                        )}
                      </div>
                    ))}
                </div>
                <ChevronDown
                  className={clsx(
                    "w-4 h-4 text-[var(--text-secondary)] group-hover/trigger:text-[var(--text-primary)] transition-[color,transform] duration-200",
                    isBankPickerOpen && "rotate-180 text-[var(--accent-color)]",
                  )}
                />
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setIsBankPickerOpen((prev) => !prev)}
              className={clsx(
                "w-full flex items-center justify-between gap-3 px-3 rounded-control border text-left transition-[background-color,border-color,box-shadow] cursor-pointer group",
                globalLogoShape === "rectangle" ? "h-[72px]" : "h-[62px]",
                isBankPickerOpen
                  ? "bg-[var(--fill-hover)] border-[var(--accent-color)] ring-2 ring-[var(--accent-color)]/20"
                  : "bg-[var(--fill)] hover:bg-[var(--fill-hover)] border-[var(--border-hairline)] hover:border-[var(--accent-color)]/40",
              )}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={clsx(
                    "bg-[var(--accent-color)]/15 text-[var(--accent-color)] flex items-center justify-center shrink-0",
                    shapeClassesMedium[globalLogoShape],
                  )}
                >
                  <Landmark className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex flex-col justify-center gap-1">
                  <span className="font-bold text-[14px] text-[var(--text-primary)] block truncate tracking-tight leading-tight">
                    Выберите банк
                  </span>
                  <span className="text-[11px] font-medium leading-tight text-[var(--text-secondary)] block truncate">
                    Из списка или создайте свой
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="flex -space-x-2">
                  {BANKS.slice(0, 3).map((b) => (
                    <div
                      key={b.id}
                      className="w-6 h-6 rounded-full bg-white dark:bg-[var(--surface-2)] ring-2 ring-white dark:ring-[var(--surface-2)] border border-[var(--border-hairline)] flex items-center justify-center overflow-hidden shadow-xs"
                    >
                      {b.logoUrl ? (
                        <img
                          src={b.logoUrl}
                          alt=""
                          aria-hidden="true"
                          className="w-3.5 h-3.5 object-contain select-none"
                        />
                      ) : (
                        <span className="text-[9px] font-black text-[var(--text-secondary)]">
                          {b.logoText}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
                <ChevronDown
                  className={clsx(
                    "w-4 h-4 text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-[color,transform] duration-200",
                    isBankPickerOpen && "rotate-180 text-[var(--accent-color)]",
                  )}
                />
              </div>
            </button>
          )}

          {/* Выпадающее меню выбора банка (чистый opacity-переход без 3D-слоя и кратная высота списка исключают мерцание нижней карточки) */}
          <AnimatePresence initial={false}>
            {isBankPickerOpen && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14, ease: "easeOut" }}
                className="absolute left-0 right-0 top-full mt-1.5 z-40 rounded-card overflow-hidden bg-white dark:bg-[var(--surface-2)] border border-[var(--border-strong)] shadow-[var(--elevation-highlight),0_16px_40px_rgba(0,0,0,0.18)] dark:shadow-[var(--elevation-highlight),0_24px_48px_rgba(0,0,0,0.75)] p-2 flex flex-col gap-1.5 antialiased"
              >
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-tertiary)] pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Поиск или название нового банка..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className={clsx(
                      "w-full h-9 pl-9 bg-[var(--fill)] focus:bg-[var(--fill-hover)] border border-[var(--border-hairline)] focus:border-[var(--accent-color)] rounded-control text-[13px] font-medium focus:outline-none text-[var(--text-primary)] placeholder-[var(--text-tertiary)] transition-[background-color,border-color]",
                      searchQuery ? "pr-8" : "pr-3",
                    )}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--text-tertiary)] hover:text-[var(--text-primary)] rounded-full hover:bg-[var(--fill-hover)] transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div
                  className={clsx(
                    "overflow-y-auto overscroll-contain scrollbar-hide flex flex-col gap-0.5 pr-0.5",
                    globalLogoShape === "rectangle"
                      ? "max-h-[198px]"
                      : "max-h-[208px]",
                  )}
                >
                  {filteredBanks.map((bank) => {
                    const isCustom = bank.id.startsWith("custom_");
                    const isCurrent = bank.id === selectedBankId;

                    return (
                      <div
                        key={bank.id}
                        className={clsx(
                          "flex items-center justify-between gap-2 rounded-control transition-colors",
                          isCurrent
                            ? "bg-[var(--percent-bg)] text-[var(--accent-color)]"
                            : "hover:bg-[var(--fill-hover)] text-[var(--text-primary)]",
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (bank.id !== selectedBankId) {
                              setCustomLogo(undefined);
                              setCustomBankName("");
                            }
                            setSelectedBankId(bank.id);
                            setIsBankPickerOpen(false);
                            setSearchQuery("");
                          }}
                          className="flex-1 min-w-0 flex items-center justify-between gap-2.5 px-2.5 py-2 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <BankLogo
                              bank={bank}
                              logoShape={globalLogoShape}
                              size="sm"
                            />
                            <span
                              className={clsx(
                                "text-[13px] truncate",
                                isCurrent ? "font-bold" : "font-semibold",
                              )}
                            >
                              {bank.name}
                            </span>
                          </div>
                          {isCurrent && (
                            <Check className="w-4 h-4 shrink-0 text-[var(--accent-color)]" />
                          )}
                        </button>

                        {isCustom && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setBankToDelete(bank.id);
                            }}
                            className="w-7 h-7 mr-1.5 rounded-full flex items-center justify-center text-[var(--text-tertiary)] hover:text-red-500 hover:bg-red-500/10 transition-colors shrink-0 cursor-pointer"
                            title="Удалить свой банк"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}

                  {filteredBanks.length === 0 && searchQuery.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedBankId("custom");
                        setCustomBankName(searchQuery.trim());
                        setCustomLogo(undefined);
                        setIsBankPickerOpen(false);
                        setSearchQuery("");
                      }}
                      className="w-full py-2.5 px-3 border border-dashed border-[var(--accent-color)]/40 bg-[var(--fill)] hover:bg-[var(--fill-hover)] rounded-control text-[var(--accent-color)] text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Добавить банк «{searchQuery.trim()}»</span>
                    </button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Блок 2: Лоток выбранных категорий + однострочная панель пресетов % */}
        <div
          ref={selectedTraySectionRef}
          className={clsx(
            "flex flex-col gap-2 transition-opacity duration-300 [overflow-anchor:none]",
            !selectedBankId && "opacity-50 pointer-events-none select-none",
          )}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-baseline gap-1.5 min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-widest text-[var(--text-secondary)]">
                Выбранные
              </span>
              <span className="text-[11px] text-[var(--text-tertiary)] truncate">
                · % необязателен
              </span>
            </div>
            <span
              className={clsx(
                "text-[11px] font-semibold tabular-nums leading-none px-2.5 py-1 rounded-full transition-colors inline-flex items-center justify-center shrink-0",
                selectedCategories.length > 0
                  ? "bg-[var(--percent-bg)] text-[var(--percent-text)]"
                  : "bg-[var(--fill)] text-[var(--text-tertiary)]",
              )}
            >
              {selectedCategories.length > 0
                ? `${selectedCategories.length} ${pluralize(
                    selectedCategories.length,
                    ["категория", "категории", "категорий"],
                  )}`
                : "Не выбрано"}
            </span>
          </div>

          {selectedCategories.length === 0 ? (
            <div className="h-9 px-3 rounded-control bg-[var(--fill)] border border-dashed border-[var(--border-hairline)] flex items-center justify-center text-center text-xs text-[var(--text-tertiary)]">
              Выберите категории из списка ниже
            </div>
          ) : (
            <div
              ref={selectedListContainerRef}
              className="max-h-[182px] overflow-y-auto overscroll-contain scrollbar-hide flex flex-col gap-1 p-0.5 -m-0.5"
            >
              <AnimatePresence initial={false}>
                {selectedCategories.map((cat) => {
                  const isFocused = cat.name === resolvedActiveCategoryName;
                  const hasPercentSign = cat.percent.includes("%");
                  const inputCharWidth = Math.min(
                    5,
                    Math.max(1, cat.percent.length),
                  );

                  return (
                    <motion.div
                      key={cat.name}
                      ref={(node) => {
                        if (node) {
                          selectedRowRefs.current.set(cat.name, node);
                        } else {
                          selectedRowRefs.current.delete(cat.name);
                        }
                      }}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{
                        opacity: 0,
                        transition: { duration: 0.12, ease: "easeOut" },
                      }}
                      transition={{ duration: 0.14, ease: "easeOut" }}
                      onClick={() => setActiveCategoryName(cat.name)}
                      className={clsx(
                        "cursor-pointer h-9 shrink-0 flex items-center justify-between gap-2 pl-3 pr-1 rounded-control border transition-[background-color,border-color,box-shadow]",
                        isFocused
                          ? "bg-[var(--fill-hover)] border-[var(--accent-color)]/60 ring-1 ring-[var(--accent-color)]/20"
                          : "bg-[var(--fill)] hover:bg-[var(--fill-hover)] border-[var(--border-hairline)]",
                      )}
                    >
                      <span
                        className="text-[13px] font-semibold text-[var(--text-primary)] truncate leading-tight flex-1 min-w-0"
                        title={cat.name}
                      >
                        {cat.name}
                      </span>

                      <div className="flex items-center gap-1 shrink-0">
                        <label
                          onClick={(e) => e.stopPropagation()}
                          className={clsx(
                            "inline-flex items-center justify-center w-[52px] h-6 px-1.5 rounded-[min(8px,var(--radius-sm))] bg-[var(--percent-bg)] border transition-[border-color,box-shadow] cursor-text",
                            isFocused
                              ? "border-[var(--accent-color)]/50"
                              : "border-[var(--accent-color)]/30 focus-within:border-[var(--accent-color)]",
                          )}
                        >
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="—"
                            value={cat.percent}
                            onFocus={() => setActiveCategoryName(cat.name)}
                            onChange={(e) =>
                              updateCategoryPercent(cat.name, e.target.value)
                            }
                            aria-label={`Процент для категории ${cat.name}`}
                            style={{
                              width: cat.percent
                                ? `${inputCharWidth}ch`
                                : "100%",
                            }}
                            className={clsx(
                              "min-w-[1ch] max-w-[34px] bg-transparent text-[12.5px] font-bold tabular-nums leading-none text-[var(--percent-text)] placeholder-[var(--text-tertiary)] focus:outline-none no-spinner",
                              cat.percent.trim() !== "" && !hasPercentSign
                                ? "text-right"
                                : "text-center",
                            )}
                          />
                          {cat.percent.trim() !== "" && !hasPercentSign && (
                            <span className="text-[11px] font-bold text-[var(--percent-text)]/85 leading-none ml-[0.5px] shrink-0 select-none pointer-events-none">
                              %
                            </span>
                          )}
                        </label>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleCategory(cat.name);
                          }}
                          className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--text-tertiary)] hover:text-red-500 hover:bg-red-500/10 transition-[background-color,color,transform] active:scale-90 cursor-pointer shrink-0"
                          title={`Убрать «${cat.name}»`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          )}

          {/* Однострочная сетка быстрых пресетов % (постоянная высота исключает скачок макета при выборе первой категории) */}
          <div
            className={clsx(
              "grid grid-cols-7 gap-1 pt-0.5 transition-opacity duration-200",
              selectedCategories.length > 0
                ? "opacity-100 pointer-events-auto"
                : "opacity-40 pointer-events-none select-none",
            )}
          >
            {QUICK_PERCENTS.map((val) => {
              const isMatch =
                selectedCategories.length > 0 &&
                activeCategoryObj &&
                activeCategoryObj.percent.trim() === val;

              return (
                <button
                  key={val}
                  type="button"
                  disabled={selectedCategories.length === 0}
                  onClick={() => handleApplyQuickPercent(val)}
                  className={clsx(
                    "h-7 rounded-control border text-[11.5px] font-bold tabular-nums leading-none inline-flex items-center justify-center active:scale-95 transition-[background-color,border-color,color,transform] cursor-pointer",
                    isMatch
                      ? "bg-[var(--percent-bg)] border-[var(--accent-color)]/50 text-[var(--percent-text)]"
                      : "bg-[var(--fill)] hover:bg-[var(--fill-hover)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                  )}
                >
                  {val}%
                </button>
              );
            })}
          </div>
        </div>

        {/* Блок 3: Поиск / создание + 2-колоночная сетка всех категорий */}
        <div
          className={clsx(
            "flex flex-col gap-2.5 transition-opacity duration-300",
            !selectedBankId && "opacity-50 pointer-events-none select-none",
          )}
        >
          <form
            onSubmit={handleCreateCategoryFromSearch}
            className="relative"
          >
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-tertiary)] pointer-events-none" />
            <input
              ref={categorySearchInputRef}
              type="text"
              placeholder="Поиск или новая категория…"
              value={categorySearchQuery}
              onChange={(e) => setCategorySearchQuery(e.target.value)}
              className={clsx(
                "w-full h-10 pl-9 bg-[var(--fill)] focus:bg-[var(--fill-hover)] hover:bg-[var(--fill-hover)] border border-[var(--border-hairline)] focus:border-[var(--accent-color)] rounded-control text-[13.5px] font-medium focus:outline-none focus:ring-2 focus:ring-[var(--accent-color)]/20 text-[var(--text-primary)] placeholder-[var(--text-tertiary)] transition-[background-color,border-color,box-shadow]",
                trimmedCategoryQuery ? "pr-[122px]" : "pr-3",
              )}
            />
            <AnimatePresence initial={false}>
              {trimmedCategoryQuery && (
                <motion.div
                  key="category-search-actions"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ duration: 0.14 }}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1"
                >
                  <button
                    type="button"
                    onClick={() => setCategorySearchQuery("")}
                    className="w-6 h-6 text-[var(--text-tertiary)] hover:text-[var(--text-primary)] rounded-full hover:bg-[var(--fill-hover)] flex items-center justify-center transition-colors cursor-pointer"
                    title="Очистить поиск"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="submit"
                    className="h-7 px-2.5 rounded-control bg-[var(--accent-color)] text-white text-[11px] font-bold leading-none inline-flex items-center justify-center gap-1 active:scale-95 transition-[filter,transform] hover:brightness-110 shadow-sm shadow-[var(--accent-color)]/20 cursor-pointer"
                  >
                    <Plus className="w-3 h-3 stroke-[2.8]" />
                    <span>{canCreateFromQuery ? "Создать" : "Выбрать"}</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </form>

          <div>
            <div className="text-[11px] font-bold uppercase tracking-widest text-[var(--text-secondary)] mb-2">
              Все категории
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {filteredCategories.map((cat) => {
                const selectedItem = selectedCategoryMap.get(cat);
                const isSelected = Boolean(selectedItem);
                const isCustomCategory = !baseCategorySet.has(cat);
                const normalizedPercent = formatPercentValue(
                  selectedItem?.percent,
                );
                const formattedPercentBadge = normalizedPercent
                  ? `${normalizedPercent}%`
                  : null;

                return (
                  <div
                    key={cat}
                    role="button"
                    tabIndex={0}
                    onClick={() => toggleCategory(cat)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        toggleCategory(cat);
                      }
                    }}
                    title={cat}
                    className={clsx(
                      "h-[38px] pl-2.5 py-1.5 rounded-control text-left transition-[background-color,color,border-color,box-shadow,transform] active:scale-95 flex items-center justify-between gap-1.5 cursor-pointer border select-none",
                      isCustomCategory && !isSelected ? "pr-1" : "pr-2.5",
                      isSelected
                        ? "bg-[var(--accent-color)] text-white border-[var(--accent-color)] shadow-sm shadow-[var(--accent-color)]/20"
                        : "bg-[var(--fill)] hover:bg-[var(--fill-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border-[var(--border-hairline)]",
                    )}
                  >
                    <span
                      className={clsx(
                        "text-[12.5px] leading-tight truncate min-w-0 flex-1",
                        isSelected ? "font-semibold" : "font-medium",
                      )}
                    >
                      {cat}
                    </span>
                    {isSelected ? (
                      <span className="text-[10px] font-bold tabular-nums leading-none px-1.5 py-0.5 rounded-[min(6px,var(--radius-sm))] bg-white/20 inline-flex items-center justify-center shrink-0">
                        {formattedPercentBadge || (
                          <Check className="w-3 h-3 stroke-[2.6]" />
                        )}
                      </span>
                    ) : (
                      isCustomCategory && (
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            setCategoryToDelete(cat);
                          }}
                          className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--text-tertiary)] hover:text-red-500 hover:bg-red-500/10 transition-[background-color,color,transform] active:scale-90 cursor-pointer shrink-0"
                          title={`Удалить свою категорию «${cat}»`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )
                    )}
                  </div>
                );
              })}

              {filteredCategories.length === 0 && trimmedCategoryQuery && (
                <button
                  type="button"
                  onClick={() => handleCreateCategoryFromSearch()}
                  className="col-span-2 w-full py-2.5 px-4 rounded-control border border-dashed border-[var(--accent-color)]/40 bg-[var(--fill)] hover:bg-[var(--fill-hover)] text-xs sm:text-sm font-semibold text-[var(--accent-color)] flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    Создать и выбрать категорию «{trimmedCategoryQuery}»
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Блок 4: Sticky-футер с контекстным Smart-доком процентов (при скролле вниз) и кнопкой сохранения */}
        <div className="pt-2.5 pb-[max(0.75rem,calc(env(safe-area-inset-bottom)+0.5rem))] border-t border-[var(--border-hairline)] mt-auto sticky -bottom-[max(0.75rem,calc(env(safe-area-inset-bottom)+0.5rem))] sm:-bottom-[max(1rem,calc(env(safe-area-inset-bottom)+0.5rem))] -mb-[max(0.75rem,calc(env(safe-area-inset-bottom)+0.5rem))] sm:-mb-[max(1rem,calc(env(safe-area-inset-bottom)+0.5rem))] -mx-3 sm:-mx-4 px-3 sm:px-4 bg-white dark:bg-[var(--surface-2)] z-20">
          {/* Smart-док быстрых процентов: плавно раскрывается только при прокрутке вниз, когда есть выбранные категории */}
          <div
            className={clsx(
              "grid transition-[grid-template-rows,opacity] duration-200 ease-out",
              isScrolledDown &&
                selectedCategories.length > 0 &&
                Boolean(activeCategoryObj)
                ? "grid-rows-[1fr] opacity-100 pointer-events-auto"
                : "grid-rows-[0fr] opacity-0 pointer-events-none",
            )}
          >
            <div className="overflow-hidden min-h-0">
              <div className="pb-2.5 flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2 px-2.5 h-8 rounded-control bg-[var(--fill)] border border-[var(--border-hairline)]">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-color)] shrink-0" />
                    <span className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate leading-tight">
                      {activeCategoryObj?.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[11px] font-medium text-[var(--text-tertiary)]">
                      Кэшбек:
                    </span>
                    <label
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center justify-center w-[52px] h-6 px-1.5 rounded-[min(8px,var(--radius-sm))] bg-[var(--percent-bg)] border border-[var(--accent-color)]/45 focus-within:border-[var(--accent-color)] transition-[border-color] cursor-text"
                    >
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="—"
                        value={activeCategoryObj?.percent || ""}
                        onChange={(e) =>
                          activeCategoryObj &&
                          updateCategoryPercent(
                            activeCategoryObj.name,
                            e.target.value,
                          )
                        }
                        aria-label={`Процент для категории ${activeCategoryObj?.name || ""}`}
                        style={{
                          width: activeCategoryObj?.percent
                            ? `${Math.min(5, Math.max(1, activeCategoryObj.percent.length))}ch`
                            : "100%",
                        }}
                        className={clsx(
                          "min-w-[1ch] max-w-[34px] bg-transparent text-[12px] font-bold tabular-nums leading-none text-[var(--percent-text)] placeholder-[var(--text-tertiary)] focus:outline-none no-spinner",
                          activeCategoryObj &&
                            activeCategoryObj.percent.trim() !== "" &&
                            !activeCategoryObj.percent.includes("%")
                            ? "text-right"
                            : "text-center",
                        )}
                      />
                      {activeCategoryObj &&
                        activeCategoryObj.percent.trim() !== "" &&
                        !activeCategoryObj.percent.includes("%") && (
                          <span className="text-[11px] font-bold text-[var(--percent-text)]/85 leading-none ml-[0.5px] shrink-0 select-none pointer-events-none">
                            %
                          </span>
                        )}
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-7 gap-1">
                  {QUICK_PERCENTS.map((val) => {
                    const isMatch =
                      activeCategoryObj &&
                      activeCategoryObj.percent.trim() === val;

                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => handleApplyQuickPercent(val)}
                        className={clsx(
                          "h-7 rounded-control border text-[11.5px] font-bold tabular-nums leading-none inline-flex items-center justify-center active:scale-95 transition-[background-color,border-color,color,transform] cursor-pointer",
                          isMatch
                            ? "bg-[var(--percent-bg)] border-[var(--accent-color)]/50 text-[var(--percent-text)]"
                            : "bg-[var(--fill)] hover:bg-[var(--fill-hover)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                        )}
                      >
                        {val}%
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSave}
            disabled={
              !selectedBankId ||
              selectedCategories.length === 0 ||
              (isCustomBank && !customBankName.trim())
            }
            className="w-full h-11 px-4 rounded-control font-bold text-[15px] text-white bg-[var(--accent-color)] hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed transition-[filter,opacity,transform] shadow-md shadow-[var(--accent-color)]/25 active:scale-95 flex items-center justify-center cursor-pointer"
          >
            <span className="leading-none">
              {initialEntry ? "Сохранить изменения" : "Сохранить банк"}
            </span>
          </button>
        </div>

        <ConfirmModal
          isOpen={!!bankToDelete}
          onClose={() => setBankToDelete(null)}
          onConfirm={() => {
            if (bankToDelete) {
              onDeleteCustomBank(bankToDelete);
              if (selectedBankId === bankToDelete) {
                setSelectedBankId("");
              }
            }
          }}
          title="Удалить пользовательский банк?"
          message="Этот банк будет удален из списка доступных. Существующие записи с этим банком не изменятся."
          confirmText="Удалить"
          cancelText="Отмена"
          variant="danger"
        />

        <ConfirmModal
          isOpen={!!categoryToDelete}
          onClose={() => setCategoryToDelete(null)}
          onConfirm={() => {
            if (categoryToDelete) {
              onDeleteCustomCategory(categoryToDelete);
              setSelectedCategories((prev) =>
                prev.filter((c) => c.name !== categoryToDelete),
              );
            }
          }}
          title="Удалить свою категорию?"
          message={
            categoryToDelete
              ? `Категория «${categoryToDelete}» будет удалена из списка ваших шаблонов. В уже сохранённых записях банков она останется.`
              : ""
          }
          confirmText="Удалить"
          cancelText="Отмена"
          variant="danger"
        />
      </div>
    );
  },
);
