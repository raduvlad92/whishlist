import type { Picture } from "../../shared/pictures.ts";
import type { useKept } from "./kept.ts";
import { refusalOf } from "./refusals.ts";
import { useUpload } from "./useUpload.ts";

/** What the form of an idea keeps about its picture. */
export type PictureDraft = {
  /** Missing until it is changed here. Then it is null if there should be none. */
  picture?: Picture | null | undefined;
};

type Kept<Draft> = Pick<ReturnType<typeof useKept<Draft>>, "value" | "amend">;

/** The picture in a form: kept with everything else that was typed there, and saved with it. */
export function usePicture<Draft extends PictureDraft>(kept: Kept<Draft>, saved: Picture | null) {
  const choose = (picture: PictureDraft["picture"]) =>
    kept.amend((draft) => ({ ...draft, picture }));
  const upload = useUpload(choose);
  return {
    /** The one that the form shows. */
    shown: kept.value.picture === undefined ? saved : kept.value.picture,
    ...upload,
    /** For one that nobody asked for. It only goes where there is none, and none was taken away. */
    suggest: (picture: Picture) => {
      if (saved || upload.pending()) return;
      kept.amend((draft) => (draft.picture === undefined ? { ...draft, picture } : draft));
    },
    remove: () => {
      upload.stop();
      choose(null);
    },
    /**
     * Saves with the ID of the picture, which is undefined if it stays as it is. Waits for one that
     * is still on its way. If it is gone by now, saving again works without it.
     */
    saveWith: async <T>(save: (pictureId: string | null | undefined) => Promise<T>): Promise<T> => {
      const chosen = (await upload.pending()) ?? kept.value.picture;
      try {
        return await save(chosen === null ? null : chosen?.id);
      } catch (error) {
        if (refusalOf(error) === "picture_gone") choose(undefined);
        throw error;
      }
    },
  };
}

export type PictureChoice = ReturnType<typeof usePicture>;
