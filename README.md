# PracticalGen — Word File Builder

Generate clean, student-style practical lab code from pasted questions or uploaded question sheets (PNG, JPG, PDF) using Gemini (`gemini-2.5-flash`), edit any question or code inline, and export a formatted Microsoft Word (`.docx`) practical file.

## Local Development

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create a `.env` file from `.env.example` and add your Gemini API key:
   ```env
   GEMINI_API_KEY=your_actual_api_key
   VITE_GEMINI_API_KEY=your_actual_api_key
   ```

3. Run the Vite development server:
   ```bash
   npm run dev
   ```
   Or run with Vercel CLI to test the `/api/generate` serverless function locally:
   ```bash
   npx vercel dev
   ```

## Deploy to Vercel

1. Push this repository to GitHub/GitLab/Bitbucket (or run `npx vercel` directly from this folder).
2. Import the project in the Vercel Dashboard:
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. Add the **Environment Variable** in **Project Settings → Environment Variables**:
   - **Name**: `GEMINI_API_KEY`
   - **Value**: your Google AI Studio Gemini API key
4. Deploy! All Gemini requests in production automatically go through `/api/generate` (`api/generate.js`) so your API key stays strictly server-side and is never exposed in the browser bundle.

## Scripts

- `npm run dev` — Start local Vite dev server
- `npm run build` — Build production bundle into `dist/`
- `npm run preview` — Preview production build locally
- `npm run lint` — Run `oxlint` checks
