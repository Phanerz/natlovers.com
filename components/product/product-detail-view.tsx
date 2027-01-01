"use client";

import {isReadySoldOut, useMonthFull} from "@/components/atelier/product-atelier-notes";
import {useEffect, useRef, useState} from "react";
import {lineExtrasTotal} from "@/lib/pricing";
import {useSitePreferences} from "@/components/site-preferences-provider";
import {useStorefront} from "@/components/storefront-provider";
import type {ProductSelection} from "@/lib/product-selection";
import type {AdminProduct} from "@/lib/admin-products";
import {copy} from "@/lib/atelier-copy";
import {addedDolls, choosablePhotos, defaultAnswers, extraLimits, isOptionsEnabled, resolveOptions, type OptionAnswers} from "@/lib/product-options";
import {PhotoPicker} from "@/components/product/photo-picker";
import {buildAddonLines, type AddonCatalogue, type AddonPick} from "@/lib/addon-shared";
import {AddonPicker} from "@/components/product/addon-picker";
import {CustomOptionsNote} from "@/components/product/custom-options-note";
import {BasicColourChoices, PersonalNote, ProductCustomizer} from "@/components/product/product-customizer";
import {ProductGallery} from "@/components/product/product-gallery";
import {ProductInfoSection} from "@/components/product/product-info-section";
import {ProductPurchasePanel} from "@/components/product/product-purchase-panel";

// The product page's two halves share one thing: the shopper's colour and note
// choices. They are made in the personalisation card down in the details
// section, but they travel with the Add to Bag button up in the purchase column,
// so the selection lives here, above both.
//
// Layout: the gallery and the purchase column are stretched to the same height
// (and the purchase column keeps its buttons at its foot), so the bottom edge of
// the fold is level on every product, whatever it offers. Below, product details
// sit on the left and personalisation on the right; a piece with nothing to
// personalise gives the details the whole width.
export function ProductDetailView({
  product,
  images,
  tintHex,
  addonCatalogue = null
}: {
  product: AdminProduct;
  images: string[];
  tintHex: string;
  addonCatalogue?: AddonCatalogue | null;
}) {
  // Measures the photo against the row it sits in: if the buying column makes the row a little taller
  // than the photo (up to 64px), the photo is aligned to the foot of its column.
  const rowRef = useRef<HTMLDivElement>(null);
  const [footAligned, setFootAligned] = useState(false);
  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const photo = row.querySelector<HTMLElement>(".pdp-gallery");
    if (!photo) return;
    const desktop = window.matchMedia("(min-width: 1024px)");
    const measure = () => {
      const extra = row.clientHeight - photo.offsetHeight;
      setFootAligned(desktop.matches && extra > 0 && extra <= 64);
    };
    measure();
    // Text and fonts settle a moment after the first paint, so measure again once they have.
    const frame = window.requestAnimationFrame(measure);
    void document.fonts?.ready.then(measure);
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    observer.observe(photo);
    window.addEventListener("resize", measure);
    window.addEventListener("load", measure);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("load", measure);
    };
  }, []);

  const [addonPicks, setAddonPicks] = useState<AddonPick[]>([]);
  const [baseColour, setBaseColour] = useState<string | null>(product.baseColourOptions[0]?.label ?? null);
  const [handleColour, setHandleColour] = useState<string | null>(product.handleColourOptions[0]?.label ?? null);
  const [personalisationNote, setPersonalisationNote] = useState("");

  // The admin-built options (extra dolls, part colours, photos, felted animals) share one note with the
  // simple base colour, handle colour and personal note, so turning one on never hides the other.
  const customOptions = isOptionsEnabled(product.customisation) ? product.customisation : null;
  // Felted animals live inside the custom options: none when those are off.
  const addonsOn = Boolean(customOptions && addonCatalogue?.species.length);
  const activePicks = addonsOn ? addonPicks : [];
  const addonLines = addonCatalogue ? buildAddonLines(addonCatalogue, activePicks) : [];
  const [answers, setAnswers] = useState<OptionAnswers>(() => (customOptions ? defaultAnswers(customOptions) : {}));
  const resolved = resolveOptions(customOptions, answers);
  const {currency, locale} = useSitePreferences();
  const extraNow = lineExtrasTotal(product, [...resolved.lines, ...addonLines], currency);

  // Extra dolls and felted animals each have their own limit.
  const limits = extraLimits(customOptions, addonCatalogue?.maxPerBag ?? 8);

  // Which photo is being ordered. The note then sits right under the photos instead of in the card below.
  const photos = choosablePhotos(product.customisation, product.images);
  const [photoIndex, setPhotoIndex] = useState<number | null>(null);
  const [shownPhoto, setShownPhoto] = useState<{index: number} | null>(null);
  const [photoMissing, setPhotoMissing] = useState(false);
  const photo = photos && photoIndex !== null ? {url: photos[photoIndex], number: photoIndex + 1} : null;
  // Sent here from the bag because the photo still has to be chosen.
  useEffect(() => {
    if (photos && window.location.hash === "#choose-photo") setPhotoMissing(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const noteInCard = product.hasPersonalisation && !photos;
  const hasCustomisation = Boolean(customOptions) || product.hasBaseColour || product.hasHandleColour || noteInCard;
  const selection: ProductSelection | undefined = hasCustomisation || photos
    ? {
        kind: "productSelection",
        ...(photo ? {photo} : {}),
        ...(product.hasBaseColour && baseColour ? {baseColour} : {}),
        ...(product.hasHandleColour && handleColour ? {handleColour} : {}),
        ...(product.hasPersonalisation && personalisationNote.trim() ? {personalisationNote: personalisationNote.trim()} : {}),
        ...(customOptions ? {custom: {answers, lines: resolved.lines, extraIdr: resolved.extraIdr}} : {}),
        ...(customOptions && activePicks.length ? {addons: activePicks, addonLines} : {})
      }
    : undefined;

  // The same Add to Bag as the one in the purchase column, repeated under the note.
  const {addToCart, cartItems} = useStorefront();
  const [addedNotice, setAddedNotice] = useState(false);
  const monthFull = useMonthFull(product);
  const outOfStock = product.soldOut || (product.stock !== null && product.stock <= 0) || isReadySoldOut(product);
  // The bag holds one line for each product, so another photo takes the place of the one already there.
  const inBag = cartItems.find((item) => item.slug === product.slug);
  // Coming back to a piece that is already in the bag starts from what was chosen for it, so changing one
  // thing never loses the rest. Once only, and never over something just chosen here.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || !inBag) return;
    restored.current = true;
    const saved = inBag.config;
    if (!saved || photoIndex !== null || personalisationNote || addonPicks.length) return;
    const at = photos && saved.photo ? photos.indexOf(saved.photo.url) : -1;
    if (at >= 0) setPhotoIndex(at);
    if (saved.baseColour && product.baseColourOptions.some((option) => option.label === saved.baseColour)) setBaseColour(saved.baseColour);
    if (saved.handleColour && product.handleColourOptions.some((option) => option.label === saved.handleColour)) setHandleColour(saved.handleColour);
    if (saved.personalisationNote) setPersonalisationNote(saved.personalisationNote);
    if (customOptions && saved.custom) setAnswers({...defaultAnswers(customOptions), ...saved.custom.answers});
    if (saved.addons) setAddonPicks(saved.addons);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inBag]);
  const changesPhoto = Boolean(photo && inBag && inBag.config?.photo?.url !== photo.url);
  function handleAddToBag() {
    if (photos && !photo) {
      setPhotoMissing(true);
      document.getElementById("choose-photo")?.scrollIntoView({behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"});
      return;
    }
    restored.current = true;
    addToCart(product.slug, changesPhoto ? 0 : 1, selection ?? null);
    setAddedNotice(true);
    window.setTimeout(() => setAddedNotice(false), 2500);
  }
  const addToBag = {
    label: outOfStock ? "Sold Out" : addedNotice ? "Added to Bag" : changesPhoto && photo ? copy[locale].changeToPhoto(photo.number) : "Add to Bag",
    disabled: outOfStock || monthFull,
    onClick: handleAddToBag
  };

  return (
    <>
      <div ref={rowRef} className="grid items-stretch gap-6 lg:grid-cols-2 lg:gap-[30px] xl:gap-[48px]">
        {/* On a laptop, when the buying column is only a little taller than the photo, the photo sits at
            the foot of its column so its bottom edge and the Add to Bag button are level. When the
            difference is large (a short screen) the photo stays top-aligned instead of being pushed far down. */}
        <div className={`flex flex-col ${footAligned ? "lg:justify-end" : ""}`}>
          <ProductGallery images={images} name={product.name} tintHex={tintHex} zoomEnabled={product.imageZoomEnabled} show={shownPhoto} />
        </div>
        <ProductPurchasePanel
          product={product}
          hasCustomisation={hasCustomisation}
          outOfStock={outOfStock}
          addToBag={addToBag}
          extra={extraNow}
          photoPicker={
            photos ? (
              <PhotoPicker
                photos={photos}
                chosen={photoIndex}
                onChoose={(index) => {
                  setPhotoIndex(index);
                  setShownPhoto({index});
                }}
                missing={photoMissing}
                note={personalisationNote}
                onNoteChange={product.hasPersonalisation ? setPersonalisationNote : undefined}
                lang={locale}
              />
            ) : null
          }
        />
      </div>

      <ProductInfoSection
        product={product}
        customiser={
          customOptions ? (
            <CustomOptionsNote
              options={customOptions}
              answers={answers}
              onChange={setAnswers}
              product={product}
              extraLines={addonLines}
              room={limits.dolls - addedDolls(customOptions, answers)}
              limitText={copy[locale].dollLimit(limits.dolls)}
              animalPicker={
                addonsOn && addonCatalogue ? <AddonPicker catalogue={addonCatalogue} picks={addonPicks} onChange={setAddonPicks} room={limits.animals - activePicks.length} limitText={copy[locale].animalLimit(limits.animals)} /> : null
              }
              colourChoices={
                <BasicColourChoices
                  hasBaseColour={product.hasBaseColour}
                  baseColourOptions={product.baseColourOptions}
                  baseColour={baseColour}
                  onBaseColourChange={setBaseColour}
                  hasHandleColour={product.hasHandleColour}
                  handleColourOptions={product.handleColourOptions}
                  handleColour={handleColour}
                  onHandleColourChange={setHandleColour}
                />
              }
              personalNote={noteInCard ? <PersonalNote value={personalisationNote} onChange={setPersonalisationNote} /> : null}
              onAddToBag={addToBag.onClick}
              addToBagLabel={addToBag.label}
              addToBagDisabled={addToBag.disabled}
            />
          ) : hasCustomisation ? (
            <ProductCustomizer
              hasBaseColour={product.hasBaseColour}
              baseColourOptions={product.baseColourOptions}
              baseColour={baseColour}
              onBaseColourChange={setBaseColour}
              hasHandleColour={product.hasHandleColour}
              handleColourOptions={product.handleColourOptions}
              handleColour={handleColour}
              onHandleColourChange={setHandleColour}
              hasPersonalisation={noteInCard}
              personalisationNote={personalisationNote}
              onPersonalisationNoteChange={setPersonalisationNote}
              onAddToBag={addToBag.onClick}
              addToBagLabel={addToBag.label}
              addToBagDisabled={addToBag.disabled}
            />
          ) : null
        }
      />
    </>
  );
}
