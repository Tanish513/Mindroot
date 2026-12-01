import os
import shutil
import win32com.client

abs_pptx = os.path.abspath("Mindroot_Master_Presentation_v2.pptx")
abs_pdf = os.path.abspath("Mindroot_Master_Presentation_v2.pdf")
out_dir = os.path.abspath("presentation_v2_slides")
os.makedirs(out_dir, exist_ok=True)

print("Opening PowerPoint application...")
ppt = win32com.client.Dispatch("PowerPoint.Application")
prs = ppt.Presentations.Open(abs_pptx, False, False, False)

print("Exporting PDF...")
prs.SaveAs(abs_pdf, 32) # 32 = ppSaveAsPDF
print(f"PDF exported: {abs_pdf} (Exists: {os.path.exists(abs_pdf)})")

# Also copy to deliverables
deliv_pdf = os.path.abspath("deliverables/Mindroot_Master_Presentation.pdf")
try:
    prs.SaveAs(deliv_pdf, 32)
    print(f"Also exported PDF to: {deliv_pdf}")
except Exception as e:
    shutil.copy2(abs_pdf, deliv_pdf)
    print(f"Copied PDF to: {deliv_pdf}")

print("Exporting slide images for visual QA inspection...")
for i in range(1, prs.Slides.Count + 1):
    slide = prs.Slides(i)
    slide_img_path = os.path.join(out_dir, f"slide_{i:02d}.png")
    slide.Export(slide_img_path, "PNG", 1920, 1080)
    print(f"  Slide {i:02d} exported to {slide_img_path}")

prs.Close()
ppt.Quit()
print("All exports completed successfully!")
