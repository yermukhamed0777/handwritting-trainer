# Handwritting Trainer

A study website that turns course material into handwriting practice. Import several syllabi, review one prompt at a time, and save your handwritten answers as notes.

## Run locally

Requires Python 3.10 or later. The browser imports PDF, DOCX, TXT, and Markdown directly. The optional standalone Python import endpoint requires Poppler for PDFs.

```sh
python3 server.py
```

Open **http://localhost:3000**. Set `PORT` to use a different port.

## Study

1. Upload one or more text-based PDFs, DOCX documents, TXT files, or Markdown files. You can also paste material. Files are limited to 10 MB each and 500,000 extracted characters. For an image-only PDF, paste text from an OCR tool.
2. Use lines like `Kinetic energy: KE = ½mv²` or `Momentum: Mass times velocity` for specific formula or definition prompts. Headings and topic lists produce open-ended recall prompts. Each document generates up to 120 prompts.
3. Write with a mouse, your finger, or Apple Pencil. Use **Show hint** and **Reveal answer** to compare your work with the source material. Open-ended prompts may have no reference answer. The app does not grade handwriting.
4. Use **Save note** to save the current handwriting. Download it as a PNG from **Saved notes**.

## iPad drawing pad

Open the site directly in iPad Safari to use Apple Pencil. To pair it with a separate screen, open the same site on both devices. On the screen showing the practice desk, choose **Connect iPad → Create pairing code**. On the iPad, choose **Connect iPad → Enter a code** and enter the eight-character code. The practice desk updates as each stroke finishes. Finish or save any work already on the desk before pairing, as pairing uses the iPad's canvas. Use the iPad's undo, redo, and clear controls to edit paired ink, and save notes from the practice desk.

For local pairing, use the computer's LAN address from both devices and allow incoming traffic on the server port. A hosted deployment needs a Python server that both devices can reach. Use HTTPS for hosted access. The Python server keeps pairing rooms in memory for up to two hours of inactivity. Vercel uses a private Blob store and Sites uses R2 to share temporary pairing rooms across requests. Hosted room access expires two hours after creation, and the host can delete the room immediately by disconnecting. A static host can serve the study tools, while pairing also needs the server.

Syllabus text, study position, and saved notes live in the current browser. The browser extracts syllabus text locally. Notes are local to the browser that saved them. The pairing server stores mirrored ink temporarily so it can deliver it to the practice desk.

## Prompt tests

```sh
npm test
```

## Deploy on Vercel

Import the repository into Vercel with the Other framework preset. The tracked `vercel.json` sets the install command, browser asset build, and API routing. Connect a **private Vercel Blob** store to the project before deploying to enable iPad pairing.

Keep the Blob integration credentials in Vercel project settings. The pairing function uses the storage credentials that Vercel provides at runtime. It stores room data privately, removes it when the host disconnects, and sets automatic deletion on stored data. A project can run the study views without storage, while pairing requires the store.

## Build for Sites

Copy `.openai/hosting.example.json` to `.openai/hosting.json` and add your Sites `project_id`. Run `npm run build` to generate the Worker and hosting manifest in `dist/`. The Worker uses the Sites-managed `BUCKET` binding.

The browser document readers are bundled with the project, with their licenses in `public/vendor/`. The Vercel build reproduces those files from the pinned dependencies.
