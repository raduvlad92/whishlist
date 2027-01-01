import { forgetBrowser } from "./browser.ts";
import { forgetForms } from "./kept.ts";
import { forgetNewIdeas } from "./newIdeas.ts";
import { forgetOpenPage } from "./openPage.ts";
import { forgetPictures } from "./pictures.ts";
import { forgetAllViews } from "./views.ts";

/** Before signing out, so that whoever uses this browser next finds nothing. */
export function forgetEverything(): Promise<void> {
  forgetAllViews();
  forgetForms();
  forgetNewIdeas();
  forgetPictures();
  forgetOpenPage();
  return forgetBrowser();
}
