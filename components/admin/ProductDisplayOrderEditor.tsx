
"use client";

import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
} from "react";

import {
  ArrowUp,
  ArrowDown,
  ChevronsUp,
  ChevronsDown,
  GripVertical,
  Package,
  Layers,
  Save,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Info,
  Loader2,
} from "lucide-react";


// =================================================
// TYPES
// =================================================

export type DisplayOrderScope =
  | "homepage"
  | "all_products"
  | "research_areas"
  | "collection";


export interface DisplayOrderItem {

  id: string;

  name: string;

  slug: string;

  product_code?: string;

  published: boolean;

  display_order: number | null;

  is_primary?: boolean;

}


export type DisplayOrderSaveResult =

  | {

      success: true;

      message: string;

      items: DisplayOrderItem[];

    }

  | {

      success: false;

      message: string;

    };


interface ProductDisplayOrderEditorProps {

  scope: DisplayOrderScope;

  collectionName?: string;

  items: DisplayOrderItem[];

  saveOrderAction: (

    expectedIds: string[],

    orderedIds: string[]

  ) => Promise<DisplayOrderSaveResult>;

}


// =================================================
// CONFIGURATION
// =================================================

const scopeLabels: Record<
  DisplayOrderScope,
  string
> = {

  homepage: "Homepage Featured Products",

  all_products: "All Products",

  research_areas: "Research Areas",

  collection: "Collection Products",

};


const scopeDescriptions: Record<
  DisplayOrderScope,
  string
> = {

  homepage:
    "Arrange products in the order they should appear in the homepage Featured Products section.",

  all_products:
    "Arrange products in the order they should appear on the All Products page.",

  research_areas:
    "Arrange the research area categories in the order they should appear on the storefront.",

  collection:
    "Arrange products within this collection independently of other storefront sections.",

};


const controlClass =
  "flex h-11 w-11 shrink-0 " +
  "items-center justify-center " +
  "rounded-lg border border-[#35303f] " +
  "bg-[#25212e] text-gray-300 " +
  "transition-colors " +
  "hover:border-purple-500 " +
  "hover:bg-[#302044] " +
  "hover:text-purple-200 " +
  "disabled:cursor-not-allowed " +
  "disabled:opacity-30";


// =================================================
// ORDER COMPARISON
// =================================================

function getIds(

  items: DisplayOrderItem[]

): string[] {

  return items.map(
    (item) => item.id
  );

}


function hasSameOrder(

  first: DisplayOrderItem[],

  second: DisplayOrderItem[]

): boolean {

  if (
    first.length !== second.length
  ) {
    return false;
  }

  return first.every(

    (item, index) =>
      item.id === second[index].id

  );

}


// =================================================
// PUBLICATION STATUS
// =================================================

function PublicationStatus({

  published,

}: {

  published: boolean;

}) {

  return (

    <span
      className={
        "inline-flex rounded-full " +
        "px-2.5 py-1 text-xs font-medium " +
        (
          published

            ? "bg-[#123024] text-green-300"

            : "bg-[#302c37] text-gray-400"
        )
      }
    >

      {
        published

          ? "Published"

          : "Unpublished"
      }

    </span>

  );

}


// =================================================
// MAIN DISPLAY ORDER EDITOR
// =================================================

export default function ProductDisplayOrderEditor({

  scope,

  collectionName,

  items,

  saveOrderAction,

}: ProductDisplayOrderEditorProps) {


  // ===============================================
  // EDITOR STATE
  // ===============================================

  const [savedItems, setSavedItems] =
    useState<DisplayOrderItem[]>(
      () => [...items]
    );


  const [orderedItems, setOrderedItems] =
    useState<DisplayOrderItem[]>(
      () => [...items]
    );


  const [draggedId, setDraggedId] =
    useState<string | null>(null);


  const [dropTargetId, setDropTargetId] =
    useState<string | null>(null);


  const [saving, setSaving] =
    useState(false);


  const [message, setMessage] =
    useState("");


  const [messageType, setMessageType] =
    useState<
      "success" | "error" | "info"
    >("info");


  const [announcement, setAnnouncement] =
    useState("");


  const savingRef = useRef(false);


  const dirty = !hasSameOrder(

    savedItems,

    orderedItems

  );


  const isResearchAreas =
    scope === "research_areas";


  const ItemIcon =
    isResearchAreas

      ? Layers

      : Package;


  const title =

    scope === "collection" &&
    collectionName

      ? collectionName

      : scopeLabels[scope];


  const itemLabel =
    isResearchAreas

      ? "research areas"

      : "products";


  const publishedCount =
    orderedItems.filter(

      (item) => item.published

    ).length;


  const featuredIds = new Set(

    scope === "homepage"

      ? orderedItems

          .filter(
            (item) => item.published
          )

          .slice(0, 4)

          .map(
            (item) => item.id
          )

      : []

  );


// =================================================
// UNSAVED CHANGE PROTECTION
// =================================================

  useEffect(() => {

    if (!dirty && !saving) {
      return;
    }

    function beforeUnload(

      event: BeforeUnloadEvent

    ) {

      event.preventDefault();

      event.returnValue = "";

    }

    window.addEventListener(

      "beforeunload",

      beforeUnload

    );

    return () => {

      window.removeEventListener(

        "beforeunload",

        beforeUnload

      );

    };

  }, [dirty, saving]);


// =================================================
// CLEAR PREVIOUS SAVE FEEDBACK
// =================================================

  function clearMessage() {

    setMessage("");

    setMessageType("info");

  }


// =================================================
// REARRANGE ITEM
// =================================================

  function moveItem(

    itemId: string,

    targetIndex: number

  ) {

    if (savingRef.current) {
      return;
    }

    const currentIndex =
      orderedItems.findIndex(

        (item) => item.id === itemId

      );

    if (
      currentIndex < 0 ||
      !Number.isInteger(targetIndex) ||
      targetIndex < 0 ||
      targetIndex >= orderedItems.length ||
      currentIndex === targetIndex
    ) {
      return;
    }


    const next = [...orderedItems];

    const [item] = next.splice(
      currentIndex,
      1
    );

    next.splice(
      targetIndex,
      0,
      item
    );


    setOrderedItems(next);

    clearMessage();

    setAnnouncement(

      `${item.name} moved to position ${
        targetIndex + 1
      } of ${next.length}.`

    );

  }


// =================================================
// DESKTOP DRAG AND DROP
// =================================================

  function handleDragStart(

    event: DragEvent<HTMLElement>,

    itemId: string

  ) {

    if (savingRef.current) {

      event.preventDefault();

      return;

    }

    event.dataTransfer.effectAllowed =
      "move";

    event.dataTransfer.setData(

      "text/plain",

      itemId

    );

    setDraggedId(itemId);

    setDropTargetId(null);

    clearMessage();

  }


  function handleDragOver(

    event: DragEvent<HTMLElement>,

    targetId: string

  ) {

    if (
      !draggedId ||
      savingRef.current
    ) {
      return;
    }

    event.preventDefault();

    event.dataTransfer.dropEffect =
      "move";

    if (targetId !== draggedId) {

      setDropTargetId(targetId);

    } else {

      setDropTargetId(null);

    }

  }


  function handleDrop(

    event: DragEvent<HTMLElement>,

    targetId: string

  ) {

    event.preventDefault();

    const sourceId =
      event.dataTransfer.getData(
        "text/plain"
      );

    if (
      !savingRef.current &&
      draggedId &&
      sourceId === draggedId &&
      sourceId !== targetId
    ) {

      const targetIndex =
        orderedItems.findIndex(

          (item) =>
            item.id === targetId

        );

      if (targetIndex >= 0) {

        moveItem(

          sourceId,

          targetIndex

        );

      }

    }

    setDraggedId(null);

    setDropTargetId(null);

  }


  function handleDragEnd() {

    setDraggedId(null);

    setDropTargetId(null);

  }


// =================================================
// RESET UNSAVED ORDER
// =================================================

  function resetOrder() {

    if (
      savingRef.current ||
      !dirty
    ) {
      return;
    }

    setOrderedItems(

      [...savedItems]

    );

    setDraggedId(null);

    setDropTargetId(null);

    setMessageType("info");

    setMessage(

      "The last saved display order has been restored."

    );

    setAnnouncement(

      "Unsaved ordering changes have been discarded."

    );

  }


// =================================================
// SAVE DISPLAY ORDER
// =================================================

  async function saveOrder() {

    if (
      savingRef.current ||
      !dirty
    ) {
      return;
    }


    savingRef.current = true;

    setSaving(true);

    clearMessage();


    try {

      const result =
        await saveOrderAction(

          getIds(savedItems),

          getIds(orderedItems)

        );


      if (!result.success) {

        setMessageType("error");

        setMessage(result.message);

        return;

      }


      setSavedItems(

        [...result.items]

      );

      setOrderedItems(

        [...result.items]

      );

      setMessageType("success");

      setMessage(result.message);

      setAnnouncement(

        "Display order saved successfully."

      );


    } catch {

      setMessageType("error");

      setMessage(

        "The display order could not be saved. Your unsaved changes have been retained. Please try again."

      );

    } finally {

      savingRef.current = false;

      setSaving(false);

      setDraggedId(null);

      setDropTargetId(null);

    }

  }


// =================================================
// EDITOR INTERFACE
// =================================================

  return (

    <section className="min-w-0 space-y-5">


      {/* ACCESSIBLE MOVEMENT ANNOUNCEMENTS */}

      <div

        aria-live="polite"

        aria-atomic="true"

        className="sr-only"

      >

        {announcement}

      </div>


      {/* =========================================
          EDITOR HEADER
      ========================================== */}

      <header className="space-y-3">

        <div className="flex flex-wrap items-center justify-between gap-3">

          <h2 className="break-words text-xl font-bold text-gray-100 sm:text-2xl">

            {title}

          </h2>

          <span className="rounded-full border border-[#493064] bg-[#302044] px-3 py-1.5 text-xs font-medium text-purple-200">

            {orderedItems.length}

            {" "}

            {itemLabel}

          </span>

        </div>

        <p className="text-sm leading-relaxed text-gray-400">

          {scopeDescriptions[scope]}

        </p>

        <p className="text-xs text-gray-400">

          {publishedCount} published

          {" · "}

          {orderedItems.length - publishedCount}

          {" unpublished"}

        </p>

      </header>


      {/* =========================================
          INSTRUCTIONS
      ========================================== */}

      <div className="flex items-start gap-3 rounded-xl border border-[#493064] bg-[#21182f] p-4">

        <Info

          size={20}

          className="mt-0.5 shrink-0 text-purple-300"

          aria-hidden="true"

        />

        <div className="min-w-0 space-y-2">

          <p className="text-sm font-semibold text-purple-200">

            How to arrange your {itemLabel}

          </p>

          <p className="text-sm leading-relaxed text-gray-300">

            Drag an item using its handle,
            or use the arrow buttons to
            change its position.

          </p>

          <p className="text-xs leading-relaxed text-gray-400">

            Ordering changes are independent
            for each storefront section.
            Click Save Display Order when finished.

          </p>

        </div>

      </div>


      {/* =========================================
          HOMEPAGE FEATURED PRODUCT NOTICE
      ========================================== */}

      {scope === "homepage" && (

        <div className="rounded-xl border border-[#493064] bg-[#1c1923] p-4">

          <p className="text-sm font-semibold text-purple-200">

            Homepage Featured Products

          </p>

          <p className="mt-2 text-sm leading-relaxed text-gray-400">

            The first four published products
            in this order are designated as the
            homepage featured positions.
            Actual storefront visibility remains
            subject to publication requirements
            and storefront integration.

          </p>

          <p className="mt-2 text-xs text-gray-400">

            Unpublished products can be
            positioned in advance without
            making them publicly visible.

          </p>

        </div>

      )}


      {/* =========================================
          EMPTY LIST
      ========================================== */}

      {orderedItems.length === 0 ? (

        <div className="flex min-h-56 flex-col items-center justify-center gap-3 rounded-xl border border-[#35303f] bg-[#1c1923] p-6 text-center">

          <ItemIcon

            size={35}

            className="text-gray-500"

            aria-hidden="true"

          />

          <h3 className="font-semibold text-gray-200">

            No {itemLabel} to arrange

          </h3>

          <p className="max-w-sm text-sm leading-relaxed text-gray-400">

            Items added to this section will
            become available for ordering.

          </p>

        </div>

      ) : (


        /* =======================================
           SORTABLE PRODUCT LIST
        ======================================== */

        <ol

          aria-label={`${title} display order`}

          className="min-w-0 space-y-2"

        >

          {orderedItems.map(

            (item, index) => {


              const isFeatured =
                featuredIds.has(item.id);


              const isDragging =
                draggedId === item.id;


              const isDropTarget =
                dropTargetId === item.id;


              const isFirst =
                index === 0;


              const isLast =
                index === orderedItems.length - 1;


              return (

                <li

                  key={item.id}

                  onDragOver={(event) =>
                    handleDragOver(
                      event,
                      item.id
                    )
                  }

                  onDrop={(event) =>
                    handleDrop(
                      event,
                      item.id
                    )
                  }

                  className={

                    "min-w-0 rounded-xl border " +

                    "bg-[#1c1923] p-3 " +

                    "transition-colors sm:p-4 " +

                    (

                      isDropTarget

                        ? "border-purple-400 ring-2 ring-purple-500/40"

                        : isFeatured

                          ? "border-[#62449c]"

                          : "border-[#35303f]"

                    ) +

                    (

                      isDragging

                        ? " opacity-50"

                        : ""

                    )

                  }

                >

                  <div className="flex flex-wrap items-center gap-3 sm:flex-nowrap">


                    {/* DRAG HANDLE */}

                    <span

                      draggable={!saving}

                      onDragStart={(event) =>
                        handleDragStart(
                          event,
                          item.id
                        )
                      }

                      onDragEnd={handleDragEnd}

                      title="Drag to rearrange"

                      aria-hidden="true"

                      className={

                        "hidden h-11 w-7 shrink-0 " +

                        "items-center justify-center " +

                        "rounded-md text-gray-500 " +

                        "sm:flex " +

                        (

                          saving

                            ? "cursor-not-allowed"

                            : "cursor-grab hover:bg-[#25212e] hover:text-purple-300 active:cursor-grabbing"

                        )

                      }

                    >

                      <GripVertical size={23}/>

                    </span>


                    {/* POSITION NUMBER */}

                    <span

                      aria-label={`Position ${index + 1}`}

                      className="flex h-8 min-w-8 shrink-0 items-center justify-center rounded-lg bg-[#25212e] px-2 text-sm font-semibold tabular-nums text-gray-300"

                    >

                      {index + 1}

                    </span>


                    {/* PRODUCT ICON */}

                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#493064] bg-[#302044]">

                      <ItemIcon

                        size={22}

                        className="text-purple-300"

                        aria-hidden="true"

                      />

                    </div>


                    {/* ITEM INFORMATION */}

                    <div className="min-w-0 flex-1 space-y-1.5">

                      <p className="break-words text-sm font-semibold text-gray-100 sm:text-base">

                        {item.name}

                      </p>

                      {item.product_code && (

                        <p className="break-all text-xs text-gray-400">

                          {item.product_code}

                        </p>

                      )}

                      <div className="flex flex-wrap items-center gap-2">

                        <PublicationStatus

                          published={item.published}

                        />

                        {isFeatured && (

                          <span className="rounded-full bg-[#302044] px-2.5 py-1 text-xs font-medium text-purple-200">

                            Featured

                          </span>

                        )}

                      </div>

                    </div>


                    {/* =================================
                        POSITION CONTROLS
                    ================================== */}

                    <div className="flex w-full flex-wrap justify-end gap-2 border-t border-[#35303f] pt-3 sm:w-auto sm:shrink-0 sm:border-0 sm:pt-0">


                      {/* MOVE TO TOP */}

                      <button

                        type="button"

                        title="Move to top"

                        aria-label={`Move ${item.name} to top`}

                        disabled={
                          saving || isFirst
                        }

                        onClick={() =>
                          moveItem(item.id, 0)
                        }

                        className={controlClass}

                      >

                        <ChevronsUp

                          size={19}

                          aria-hidden="true"

                        />

                      </button>


                      {/* MOVE UP */}

                      <button

                        type="button"

                        title="Move up"

                        aria-label={`Move ${item.name} up`}

                        disabled={
                          saving || isFirst
                        }

                        onClick={() =>
                          moveItem(
                            item.id,
                            index - 1
                          )
                        }

                        className={controlClass}

                      >

                        <ArrowUp

                          size={19}

                          aria-hidden="true"

                        />

                      </button>


                      {/* MOVE DOWN */}

                      <button

                        type="button"

                        title="Move down"

                        aria-label={`Move ${item.name} down`}

                        disabled={
                          saving || isLast
                        }

                        onClick={() =>
                          moveItem(
                            item.id,
                            index + 1
                          )
                        }

                        className={controlClass}

                      >

                        <ArrowDown

                          size={19}

                          aria-hidden="true"

                        />

                      </button>


                      {/* MOVE TO BOTTOM */}

                      <button

                        type="button"

                        title="Move to bottom"

                        aria-label={`Move ${item.name} to bottom`}

                        disabled={
                          saving || isLast
                        }

                        onClick={() =>
                          moveItem(
                            item.id,
                            orderedItems.length - 1
                          )
                        }

                        className={controlClass}

                      >

                        <ChevronsDown

                          size={19}

                          aria-hidden="true"

                        />

                      </button>

                    </div>

                  </div>

                </li>

              );

            }

          )}

        </ol>

      )}


      {/* =========================================
          SAVE FEEDBACK
      ========================================== */}

      {message && (

        <div

          role={
            messageType === "error"

              ? "alert"

              : "status"
          }

          className={

            "flex items-start gap-3 " +

            "rounded-xl border p-4 text-sm " +

            (

              messageType === "success"

                ? "border-[#24573d] bg-[#123024] text-green-300"

                : messageType === "error"

                  ? "border-[#71303f] bg-[#371c23] text-red-300"

                  : "border-[#493064] bg-[#21182f] text-purple-200"

            )

          }

        >

          {

            messageType === "success"

              ? (

                <CheckCircle2

                  size={20}

                  className="shrink-0"

                  aria-hidden="true"

                />

              )

              : messageType === "error"

                ? (

                  <AlertCircle

                    size={20}

                    className="shrink-0"

                    aria-hidden="true"

                  />

                )

                : (

                  <Info

                    size={20}

                    className="shrink-0"

                    aria-hidden="true"

                  />

                )

          }

          <p className="min-w-0 break-words leading-relaxed">

            {message}

          </p>

        </div>

      )}


      {/* =========================================
          STICKY SAVE CONTROLS
      ========================================== */}

      <div className="sticky bottom-0 z-20 rounded-xl border border-[#493064] bg-[#141218] p-4 shadow-lg">


        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">


          {/* SAVE STATUS */}

          <div className="min-w-0">

            <p

              role="status"

              className={

                "text-sm font-medium " +

                (

                  dirty

                    ? "text-amber-300"

                    : "text-gray-300"

                )

              }

            >

              {

                saving

                  ? "Saving display order..."

                  : dirty

                    ? "You have unsaved ordering changes."

                    : "No unsaved changes."

              }

            </p>

            <p className="mt-1 text-xs leading-relaxed text-gray-400">

              Changing the display order does
              not change prices, inventory or
              product publication status.

            </p>

          </div>


          {/* ACTION BUTTONS */}

          <div className="flex flex-col gap-2 sm:flex-row lg:shrink-0">


            <button

              type="button"

              disabled={
                saving || !dirty
              }

              onClick={resetOrder}

              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-[#35303f] bg-[#25212e] px-4 py-3 text-sm font-medium text-gray-200 hover:border-purple-500 disabled:cursor-not-allowed disabled:opacity-40"

            >

              <RotateCcw

                size={17}

                aria-hidden="true"

              />

              Reset Changes

            </button>


            <button

              type="button"

              disabled={
                saving || !dirty
              }

              onClick={saveOrder}

              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#7544ce] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#8755df] disabled:cursor-not-allowed disabled:opacity-40"

            >

              {saving ? (

                <Loader2

                  size={18}

                  className="animate-spin"

                  aria-hidden="true"

                />

              ) : (

                <Save

                  size={18}

                  aria-hidden="true"

                />

              )}

              {

                saving

                  ? "Saving..."

                  : "Save Display Order"

              }

            </button>

          </div>

        </div>

      </div>

    </section>

  );

}
