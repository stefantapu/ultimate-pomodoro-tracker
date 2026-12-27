# ForgeActivity

The personal site lives in `profile/`. Use `npm run dev` and `npm run build`.
The original Pomodoro app still runs with `npm run timer:dev`.

The Windows app samples the current desktop every 15 seconds. The counter
requires an unlocked default desktop and input in the last five minutes.
Long gaps such as sleep are skipped. This is an estimate, including short
breaks and excluding long video playback without input.

The executable, DPAPI-protected writer key and local daily totals are in
`%LOCALAPPDATA%\ForgeActivity`. The app uses Madrid calendar days. A completed
day is sent on the next run or at midnight, with retries every 15 minutes.
Offline days with no samples have no record. Only the day and rounded minutes
go to Supabase. Missing and zero days use the darkest shade.

To pause, end ForgeActivity.exe in Task Manager. To disable startup, remove
ForgeActivity.lnk from shell:startup. To resume, run the installed executable.
Keep writer.dpapi local. It only works under the same Windows account.

To rebuild from the repository root in PowerShell, stop the running copy first.

```powershell
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /r:System.Security.dll "/out:$env:LOCALAPPDATA\ForgeActivity\ForgeActivity.exe" .\tracker\ForgeActivity.cs
```
