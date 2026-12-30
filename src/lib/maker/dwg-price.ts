// What a DWG costs the person, told to them before it is made. AutoCAD charges by the second, so the exact charge is only
// known afterwards: they are shown the usual range and the most it can ever be.
/** The longest AutoCAD may work on one drawing. Nobody is charged for more seconds than this. */
export const LONGEST = 100;
const USUAL = [30, 60];
/** Whole rupees, rounded up, from the price of one second. */
export const dwgPrice = (perSecond: number) => ({ from: Math.ceil(perSecond * USUAL[0]), to: Math.ceil(perSecond * USUAL[1]), most: Math.ceil(perSecond * LONGEST) });
