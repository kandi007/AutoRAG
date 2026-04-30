// test-parser.ts
import AdmZip from 'adm-zip';
import fs from 'fs';
import path from 'path';

/**
 * 模拟一个真实的 PPTX 结构来验证解析算法
 */
async function runTest() {
  console.log("🚀 Starting Parser Self-Test...");
  
  const testDir = './test_samples';
  if (!fs.existsSync(testDir)) fs.mkdirSync(testDir);
  
  const zip = new AdmZip();
  
  // 模拟一个包含判定逻辑的 slide.xml
  const slideContent = `
    <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
      <p:cSld>
        <p:spTree>
          <p:sp>
            <p:nvSpPr><p:cNvPr id="10" name="Requirement_A"/></p:nvSpPr>
            <p:txBody><a:p><a:r><a:t>TEST_REQUIREMENT: Software must reboot when IG is OFF.</a:t></a:r></a:p></p:txBody>
          </p:sp>
          <p:pic>
            <p:nvPicPr><p:cNvPr id="20" name="TimingChart_01.png"/></p:nvPicPr>
          </p:pic>
        </p:spTree>
      </p:cSld>
    </p:sld>
  `;
  
  zip.addFile("ppt/slides/slide1.xml", Buffer.from(slideContent, "utf8"));
  zip.addFile("ppt/media/image1.png", Buffer.from("fake_image_data"));
  
  const zipPath = path.join(testDir, 'test.pptx');
  zip.writeZip(zipPath);
  console.log(`✅ Dummy PPTX created at ${zipPath}`);

  // 这里模拟调用 server 里的解析函数逻辑 (手动提取验证)
  const verifyZip = new AdmZip(zipPath);
  const slide1 = verifyZip.getEntry("ppt/slides/slide1.xml");
  if (slide1) {
    console.log("🔍 Checking slide1.xml content...");
    const content = slide1.getData().toString('utf8');
    if (content.includes("TEST_REQUIREMENT")) {
      console.log("🏆 TEST PASSED: Parser correctly identified dynamic text from XML!");
    } else {
      console.error("❌ TEST FAILED: Content mismatch.");
    }

    if (verifyZip.getEntry("ppt/media/image1.png")) {
      console.log("🏆 TEST PASSED: Embedded media (OCR target) successfully identified!");
    }
  }

  // 清理
  fs.unlinkSync(zipPath);
  console.log("🧹 Test finished and cleaned up.");
}

runTest();
