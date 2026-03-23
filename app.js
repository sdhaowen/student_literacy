const STORAGE_KEY = "literacyDashboardDataV1";
const PERIODS = [
  { key: "halfYear", label: "半年" },
  { key: "oneYear", label: "一年" },
  { key: "fiveYear", label: "五年" },
];
const PERIOD_ALIAS = {
  半年: "halfYear",
  一年: "oneYear",
  五年: "fiveYear",
  halfYear: "halfYear",
  oneYear: "oneYear",
  fiveYear: "fiveYear",
};

const DIMENSIONS = [
  {
    key: "scientificConcept",
    label: "科学观念",
    adviceLow: "建议通过生活化情境联系科学原理，强化概念迁移与应用。",
  },
  {
    key: "scientificThinking",
    label: "科学思维",
    adviceLow: "建议增加模型建构、推理论证和多路径解释训练。",
  },
  {
    key: "inquiryPractice",
    label: "探究实践",
    adviceLow: "建议加强实验搜集证据与证据论证的教学引导。",
  },
  {
    key: "attitudeResponsibility",
    label: "态度责任",
    adviceLow: "建议通过真实议题提升好奇心、理性表达与社会责任感。",
  },
  {
    key: "valueAddedGrowth",
    label: "增值成长度",
    adviceLow: "建议持续追踪学习轨迹，优化个别化支持策略以提高净增长。",
  },
  {
    key: "engineeringInnovation",
    label: "工程设计与创新",
    adviceLow: "建议引入工程挑战任务，强化方案迭代与原型改进。",
  },
  {
    key: "teamworkCommunication",
    label: "团队协作与交流",
    adviceLow: "建议设计小组协作角色轮换，提升倾听、协商与表达能力。",
  },
  {
    key: "interdisciplinaryApplication",
    label: "跨学科应用",
    adviceLow: "建议增加科学与数学、技术、STSE 联动的综合任务。",
  },
];

const VALUE_ADDED_KEY = "valueAddedGrowth";
const EDITABLE_DIMENSIONS = DIMENSIONS.filter((item) => item.key !== VALUE_ADDED_KEY);
const COLORS = ["#6366f1", "#10b981", "#f59e0b", "#ef4444", "#14b8a6", "#8b5cf6"];
const IMPORT_BATCH_SIZE = 500;
const ENTRY_PAGE_SIZE = 200;
const LARGE_IMPORT_FILE_BYTES = 15 * 1024 * 1024;
const LARGE_IMPORT_ROW_THRESHOLD = 20000;

const state = {
  data: null,
  selectedPeriod: "halfYear",
  viewMode: "personal",
  selectedSchoolId: "",
  selectedClassId: "",
  selectedStudentId: "",
  classCompareIds: [],
  schoolCompareIds: [],
  entryPage: 1,
  entryJumpStudentId: "",
};

let chartInstance;

document.addEventListener("DOMContentLoaded", init);

function init() {
  bindStaticControls();
  state.data = loadData();
  populatePeriodOptions();
  initSelectionDefaults();
  renderAll();
  window.addEventListener("resize", () => chartInstance?.resize());
}

function bindStaticControls() {
  document.getElementById("periodSelect").addEventListener("change", (event) => {
    state.selectedPeriod = event.target.value;
    state.entryPage = 1;
    saveData();
    renderAll();
  });

  document.getElementById("viewModeSelect").addEventListener("change", (event) => {
    state.viewMode = event.target.value;
    renderAll();
  });

  document.getElementById("schoolSelect").addEventListener("change", (event) => {
    state.selectedSchoolId = event.target.value;
    state.entryPage = 1;
    state.entryJumpStudentId = "";
    ensureSelectedClassAndStudent();
    renderAll();
  });

  document.getElementById("classSelect").addEventListener("change", (event) => {
    state.selectedClassId = event.target.value;
    state.entryPage = 1;
    state.entryJumpStudentId = "";
    ensureSelectedStudent();
    renderAll();
  });

  document.getElementById("studentSelect").addEventListener("change", (event) => {
    state.selectedStudentId = event.target.value;
    renderAll();
  });

  document.getElementById("saveTableBtn").addEventListener("click", saveEntryTable);
  document.getElementById("importExcelBtn").addEventListener("click", importExcel);
  document.getElementById("downloadTemplateBtn").addEventListener("click", downloadTemplate);
  document.getElementById("exportImageBtn").addEventListener("click", exportChartImage);
}

function populatePeriodOptions() {
  const select = document.getElementById("periodSelect");
  select.innerHTML = PERIODS.map(
    (period) => `<option value="${period.key}" ${state.selectedPeriod === period.key ? "selected" : ""}>${period.label}</option>`
  ).join("");
}

function initSelectionDefaults() {
  const schools = state.data.schools;
  if (!schools.length) {
    return;
  }

  if (!state.selectedSchoolId || !getSchoolById(state.selectedSchoolId)) {
    state.selectedSchoolId = schools[0].id;
  }
  ensureSelectedClassAndStudent();

  if (!state.classCompareIds.length) {
    const allClassIds = getAllClasses().map((item) => item.id);
    state.classCompareIds = allClassIds.slice(0, 2);
  }
  if (!state.schoolCompareIds.length) {
    state.schoolCompareIds = schools.slice(0, 2).map((school) => school.id);
  }
}

function loadData() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    const generated = generateMockData();
    normalizeData(generated);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(generated));
    return generated;
  }

  try {
    const parsed = JSON.parse(raw);
    normalizeData(parsed);
    return parsed;
  } catch (error) {
    const generated = generateMockData();
    normalizeData(generated);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(generated));
    return generated;
  }
}

function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data));
}

function normalizeData(data) {
  data.version = 1;
  data.schools.forEach((school) => {
    school.classes.forEach((klass) => {
      klass.students.forEach((student) => {
        normalizeStudentData(student);
      });
    });
  });
}

function normalizeStudentData(student) {
  if (!student.periodData || typeof student.periodData !== "object") {
    student.periodData = {};
  }
  const knownPeriods = Object.keys(student.periodData).filter((key) => PERIOD_ALIAS[key]);
  if (!knownPeriods.length) {
    ensurePeriodData(student, "halfYear");
    return;
  }
  knownPeriods.forEach((periodKey) => {
    ensurePeriodData(student, periodKey);
  });
}

function generateMockData() {
  const schoolDefs = [
    { id: "school-a", name: "北城实验学校", classPrefix: "七年级" },
    { id: "school-b", name: "东湖第一学校", classPrefix: "八年级" },
    { id: "school-c", name: "南山科学中学", classPrefix: "九年级" },
  ];

  const schools = schoolDefs.map((schoolDef, schoolIndex) => {
    const classes = Array.from({ length: 3 }).map((_, classIndex) => {
      const classId = `${schoolDef.id}-class-${classIndex + 1}`;
      const className = `${schoolDef.classPrefix}${classIndex + 1}班`;
      const students = Array.from({ length: 46 }).map((__, studentIndex) =>
        createMockStudent(schoolIndex, classIndex, studentIndex)
      );
      return { id: classId, name: className, students };
    });

    return {
      id: schoolDef.id,
      name: schoolDef.name,
      classes,
    };
  });

  return { version: 1, schools };
}

function createMockStudent(schoolIndex, classIndex, studentIndex) {
  const sid = `${schoolIndex + 1}${classIndex + 1}${String(studentIndex + 1).padStart(2, "0")}`;
  const student = {
    id: `S${sid}`,
    name: `学生${sid}`,
    periodData: {},
  };

  PERIODS.forEach((period, periodIndex) => {
    const baseline = {};
    const current = {};
    EDITABLE_DIMENSIONS.forEach((dimension, dimIndex) => {
      const seed = (schoolIndex + 1) * 101 + (classIndex + 1) * 17 + (studentIndex + 1) * 13 + dimIndex * 19;
      const start = 48 + (seed % 32);
      const growth = ((seed + periodIndex * 11) % 15) - 3 + periodIndex * 2;
      baseline[dimension.key] = clamp(start + periodIndex * 3, 25, 95);
      current[dimension.key] = clamp(baseline[dimension.key] + growth, 20, 100);
    });

    const weight = 1 + ((studentIndex + periodIndex) % 3) * 0.2;
    student.periodData[period.key] = {
      baseline,
      current,
      weight,
      valueAddedRaw: 0,
      lockBaseline: false,
    };
  });

  ensureAllPeriods(student);
  return student;
}

function ensureAllPeriods(student) {
  PERIODS.forEach((period) => {
    ensurePeriodData(student, period.key);
  });
}

function ensurePeriodData(student, periodKey) {
  if (!student.periodData) {
    student.periodData = {};
  }
  if (!student.periodData[periodKey]) {
    student.periodData[periodKey] = {
      baseline: {},
      current: {},
      weight: 1,
      valueAddedRaw: 0,
      lockBaseline: false,
    };
  }

  const record = student.periodData[periodKey];
  if (!Number.isFinite(Number(record.weight))) {
    record.weight = 1;
  }
  if (typeof record.lockBaseline !== "boolean") {
    record.lockBaseline = false;
  }

  const previousPeriod = getPreviousPeriod(periodKey);
  EDITABLE_DIMENSIONS.forEach((dimension) => {
    const prevValue = previousPeriod
      ? Number(student.periodData[previousPeriod]?.current?.[dimension.key])
      : undefined;
    const hasPreviousValue = Number.isFinite(prevValue);
    const shouldSyncBaseline = previousPeriod && !record.lockBaseline && hasPreviousValue;

    if (shouldSyncBaseline) {
      record.baseline[dimension.key] = clamp(prevValue, 0, 100);
    } else if (!Number.isFinite(Number(record.baseline[dimension.key]))) {
      record.baseline[dimension.key] = hasPreviousValue ? clamp(prevValue, 0, 100) : 60;
    } else {
      record.baseline[dimension.key] = clamp(Number(record.baseline[dimension.key]), 0, 100);
    }

    if (!Number.isFinite(Number(record.current[dimension.key]))) {
      record.current[dimension.key] = record.baseline[dimension.key];
    } else {
      record.current[dimension.key] = clamp(Number(record.current[dimension.key]), 0, 100);
    }
  });

  recalcValueAdded(record);
}

function alignAllBaselines() {
  state.data.schools.forEach((school) => {
    school.classes.forEach((klass) => {
      klass.students.forEach((student) => {
        alignStudentBaselines(student);
      });
    });
  });
}

function alignStudentBaselines(student) {
  PERIODS.forEach((period) => {
    const hasExistingData = Boolean(student.periodData?.[period.key]);
    if (hasExistingData || period.key === state.selectedPeriod) {
      ensurePeriodData(student, period.key);
    }
  });
}

function getPreviousPeriod(periodKey) {
  if (periodKey === "oneYear") {
    return "halfYear";
  }
  if (periodKey === "fiveYear") {
    return "oneYear";
  }
  return null;
}

function recalcValueAdded(record) {
  const baselineAvg = averageOfDimensions(record.baseline, EDITABLE_DIMENSIONS.map((item) => item.key));
  const currentAvg = averageOfDimensions(record.current, EDITABLE_DIMENSIONS.map((item) => item.key));
  const weight = Number(record.weight) || 1;
  const raw = (currentAvg - baselineAvg) * weight;
  record.valueAddedRaw = round(raw, 2);
  record.baseline[VALUE_ADDED_KEY] = 50;
  record.current[VALUE_ADDED_KEY] = clamp(50 + raw, 0, 100);
}

function renderAll() {
  alignBaselinesForCurrentView();
  populateSelectors();
  renderCompareSelectors();
  togglePanelsByMode();
  renderEntryTable();
  renderChartAndMetrics();
}

function alignBaselinesForCurrentView() {
  if (state.viewMode === "personal") {
    const student = getStudentById(state.selectedStudentId);
    if (student) {
      alignStudentBaselines(student);
    }
    return;
  }

  if (state.viewMode === "class") {
    const klass = getClassById(state.selectedClassId);
    klass?.students?.forEach((student) => alignStudentBaselines(student));
    return;
  }

  if (state.viewMode === "classCompare") {
    state.classCompareIds.slice(0, 5).forEach((classId) => {
      const klass = getClassById(classId);
      klass?.students?.forEach((student) => alignStudentBaselines(student));
    });
    return;
  }

  state.schoolCompareIds.forEach((schoolId) => {
    const school = getSchoolById(schoolId);
    school?.classes?.forEach((klass) => {
      klass.students.forEach((student) => alignStudentBaselines(student));
    });
  });
}

function populateSelectors() {
  const schoolSelect = document.getElementById("schoolSelect");
  schoolSelect.innerHTML = state.data.schools
    .map((school) => `<option value="${school.id}" ${school.id === state.selectedSchoolId ? "selected" : ""}>${school.name}</option>`)
    .join("");

  const selectedSchool = getSchoolById(state.selectedSchoolId);
  const classSelect = document.getElementById("classSelect");
  const classes = selectedSchool?.classes || [];
  if (!classes.find((item) => item.id === state.selectedClassId) && classes.length) {
    state.selectedClassId = classes[0].id;
  }

  classSelect.innerHTML = classes
    .map((klass) => `<option value="${klass.id}" ${klass.id === state.selectedClassId ? "selected" : ""}>${klass.name}</option>`)
    .join("");

  const selectedClass = getClassById(state.selectedClassId);
  const students = selectedClass?.students || [];
  const studentSelect = document.getElementById("studentSelect");
  if (!students.find((item) => item.id === state.selectedStudentId) && students.length) {
    state.selectedStudentId = students[0].id;
  }

  studentSelect.innerHTML = students
    .map((student) => `<option value="${student.id}" ${student.id === state.selectedStudentId ? "selected" : ""}>${student.name}（${student.id}）</option>`)
    .join("");
}

function renderCompareSelectors() {
  const classListContainer = document.getElementById("classCompareList");
  const classItems = getAllClasses();
  if (!state.classCompareIds.length) {
    state.classCompareIds = classItems.slice(0, 2).map((item) => item.id);
  }

  classListContainer.innerHTML = classItems
    .map((item) => {
      const checked = state.classCompareIds.includes(item.id) ? "checked" : "";
      return `
        <label class="flex items-start gap-2 rounded-md border border-slate-200 p-2 hover:bg-slate-50">
          <input type="checkbox" class="mt-1" data-class-compare="${item.id}" ${checked} />
          <span>${item.schoolName} / ${item.className}</span>
        </label>
      `;
    })
    .join("");

  classListContainer.querySelectorAll("input[data-class-compare]").forEach((input) => {
    input.addEventListener("change", (event) => {
      const classId = event.target.dataset.classCompare;
      if (event.target.checked) {
        if (!state.classCompareIds.includes(classId)) {
          state.classCompareIds.push(classId);
        }
      } else {
        state.classCompareIds = state.classCompareIds.filter((id) => id !== classId);
      }

      if (state.classCompareIds.length > 5) {
        state.classCompareIds = state.classCompareIds.slice(0, 5);
        renderAll();
        setStatus("班级对比最多支持 5 个，已自动限制。");
        return;
      }
      renderChartAndMetrics();
    });
  });

  const schoolListContainer = document.getElementById("schoolCompareList");
  if (!state.schoolCompareIds.length) {
    state.schoolCompareIds = state.data.schools.slice(0, 2).map((school) => school.id);
  }

  schoolListContainer.innerHTML = state.data.schools
    .map((school) => {
      const checked = state.schoolCompareIds.includes(school.id) ? "checked" : "";
      return `
        <label class="flex items-start gap-2 rounded-md border border-slate-200 p-2 hover:bg-slate-50">
          <input type="checkbox" class="mt-1" data-school-compare="${school.id}" ${checked} />
          <span>${school.name}</span>
        </label>
      `;
    })
    .join("");

  schoolListContainer.querySelectorAll("input[data-school-compare]").forEach((input) => {
    input.addEventListener("change", (event) => {
      const schoolId = event.target.dataset.schoolCompare;
      if (event.target.checked) {
        if (!state.schoolCompareIds.includes(schoolId)) {
          state.schoolCompareIds.push(schoolId);
        }
      } else {
        state.schoolCompareIds = state.schoolCompareIds.filter((id) => id !== schoolId);
      }
      renderChartAndMetrics();
    });
  });
}

function togglePanelsByMode() {
  const isPersonal = state.viewMode === "personal";
  const isClassCompare = state.viewMode === "classCompare";
  const isSchoolCompare = state.viewMode === "schoolCompare";

  document.getElementById("studentSelectWrap").classList.toggle("hidden", !isPersonal);
  document.getElementById("classComparePanel").classList.toggle("hidden", !isClassCompare);
  document.getElementById("schoolComparePanel").classList.toggle("hidden", !isSchoolCompare);
}

function renderEntryTable() {
  const selectedClass = getClassById(state.selectedClassId);
  const wrap = document.getElementById("entryTableWrap");
  if (!selectedClass) {
    wrap.innerHTML = `<p class="p-3 text-sm text-slate-500">请先选择班级。</p>`;
    return;
  }

  const totalStudents = selectedClass.students.length;
  const totalPages = Math.max(1, Math.ceil(totalStudents / ENTRY_PAGE_SIZE));
  state.entryPage = Math.min(Math.max(state.entryPage, 1), totalPages);
  const pageStart = (state.entryPage - 1) * ENTRY_PAGE_SIZE;
  const pageStudents = selectedClass.students.slice(pageStart, pageStart + ENTRY_PAGE_SIZE);

  const headers = [
    "学号",
    "姓名",
    ...EDITABLE_DIMENSIONS.map((dim) => dim.label),
    "增值成长度（自动）",
    "权重",
    "基准均值",
  ];

  const rows = pageStudents
    .map((student) => {
      ensurePeriodData(student, state.selectedPeriod);
      const record = student.periodData[state.selectedPeriod];
      const baselineMean = averageOfDimensions(record.baseline, EDITABLE_DIMENSIONS.map((item) => item.key));
      const valueAdded = Number(record.current[VALUE_ADDED_KEY] || 50);

      return `
      <tr data-student-id="${student.id}" class="border-b border-slate-100">
        <td class="whitespace-nowrap px-2 py-2 text-xs">${student.id}</td>
        <td class="whitespace-nowrap px-2 py-2 text-xs">${student.name}</td>
        ${EDITABLE_DIMENSIONS.map(
          (dim) => `
          <td class="px-2 py-2">
            <input
              data-field="${dim.key}"
              type="number"
              min="0"
              max="100"
              step="0.1"
              value="${Number(record.current[dim.key]).toFixed(1)}"
              class="w-20 rounded border border-slate-300 px-1 py-1 text-xs outline-none ring-indigo-200 focus:ring-2"
            />
          </td>`
        ).join("")}
        <td class="px-2 py-2 text-xs font-semibold text-indigo-600">${valueAdded.toFixed(1)}</td>
        <td class="px-2 py-2">
          <input
            data-field="weight"
            type="number"
            min="0.2"
            max="3"
            step="0.1"
            value="${Number(record.weight || 1).toFixed(1)}"
            class="w-16 rounded border border-slate-300 px-1 py-1 text-xs outline-none ring-indigo-200 focus:ring-2"
          />
        </td>
        <td class="px-2 py-2 text-xs text-slate-500">${baselineMean.toFixed(1)}</td>
      </tr>`;
    })
    .join("");

  wrap.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-2 py-2 text-xs text-slate-600">
      <span>共 ${totalStudents} 人，当前第 ${state.entryPage} / ${totalPages} 页（每页 ${ENTRY_PAGE_SIZE} 人）</span>
      <div class="flex items-center gap-2">
        <label for="entryJumpInput" class="whitespace-nowrap text-xs text-slate-600">跳页到学号</label>
        <input
          id="entryJumpInput"
          data-entry-jump-input
          type="text"
          placeholder="例如 S1101"
          class="w-28 rounded border border-slate-300 px-2 py-1 text-xs outline-none ring-indigo-200 focus:ring-2"
        />
        <button
          type="button"
          data-entry-jump-btn
          class="rounded border border-indigo-300 bg-indigo-50 px-2 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
        >
          定位
        </button>
      </div>
    </div>
    <table class="min-w-full text-left text-xs">
      <thead class="sticky top-0 bg-slate-50">
        <tr class="border-b border-slate-200">
          ${headers.map((item) => `<th class="whitespace-nowrap px-2 py-2 font-semibold text-slate-700">${item}</th>`).join("")}
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="flex items-center justify-between border-t border-slate-200 bg-white px-2 py-2">
      <button
        type="button"
        data-entry-page-prev
        class="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
        ${state.entryPage <= 1 ? "disabled" : ""}
      >
        上一页
      </button>
      <button
        type="button"
        data-entry-page-next
        class="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
        ${state.entryPage >= totalPages ? "disabled" : ""}
      >
        下一页
      </button>
    </div>
  `;

  const prevBtn = wrap.querySelector("button[data-entry-page-prev]");
  const nextBtn = wrap.querySelector("button[data-entry-page-next]");
  const jumpInput = wrap.querySelector("input[data-entry-jump-input]");
  const jumpBtn = wrap.querySelector("button[data-entry-jump-btn]");
  if (jumpInput) {
    jumpInput.value = state.entryJumpStudentId || "";
    jumpInput.addEventListener("input", (event) => {
      state.entryJumpStudentId = event.target.value;
    });
    jumpInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        jumpToStudentEntryPage(event.target.value);
      }
    });
  }
  jumpBtn?.addEventListener("click", () => {
    jumpToStudentEntryPage(jumpInput?.value || "");
  });

  prevBtn?.addEventListener("click", () => {
    if (state.entryPage > 1) {
      state.entryPage -= 1;
      renderEntryTable();
    }
  });
  nextBtn?.addEventListener("click", () => {
    if (state.entryPage < totalPages) {
      state.entryPage += 1;
      renderEntryTable();
    }
  });
}

function saveEntryTable() {
  const selectedClass = getClassById(state.selectedClassId);
  if (!selectedClass) {
    setStatus("未找到班级，无法保存。");
    return;
  }

  const rows = document.querySelectorAll("#entryTableWrap tbody tr[data-student-id]");
  let changedCount = 0;

  rows.forEach((row) => {
    const studentId = row.dataset.studentId;
    const student = selectedClass.students.find((item) => item.id === studentId);
    if (!student) {
      return;
    }
    ensurePeriodData(student, state.selectedPeriod);
    const record = student.periodData[state.selectedPeriod];
    let rowChanged = false;

    EDITABLE_DIMENSIONS.forEach((dimension) => {
      const input = row.querySelector(`input[data-field="${dimension.key}"]`);
      if (!input) {
        return;
      }
      const value = clamp(Number(input.value), 0, 100);
      if (!Number.isFinite(value)) {
        return;
      }
      if (Number(record.current[dimension.key]) !== value) {
        record.current[dimension.key] = value;
        rowChanged = true;
      }
    });

    const weightInput = row.querySelector('input[data-field="weight"]');
    if (weightInput) {
      const weight = clamp(Number(weightInput.value), 0.2, 3);
      if (Number(record.weight) !== weight) {
        record.weight = weight;
        rowChanged = true;
      }
    }

    if (rowChanged) {
      recalcValueAdded(record);
      changedCount += 1;
    }
  });

  saveData();
  renderAll();
  setStatus(`已保存第 ${state.entryPage} 页 ${changedCount} 名学生的${getPeriodLabel(state.selectedPeriod)}录入数据。`);
}

function importExcel() {
  const input = document.getElementById("excelInput");
  const file = input.files?.[0];
  if (!file) {
    setStatus("请先选择 Excel 文件。");
    return;
  }

  const reader = new FileReader();
  reader.onload = async (event) => {
    let largeImportHint = "";
    try {
      setStatus("正在解析 Excel，请稍候...");
      const workbook = XLSX.read(event.target.result, {
        type: "array",
        dense: true,
        cellText: false,
        cellNF: false,
        cellHTML: false,
      });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const estimatedRows = estimateSheetDataRowCount(firstSheet);
      largeImportHint = buildLargeImportHint(file.size, estimatedRows);
      if (largeImportHint) {
        setStatus(`${largeImportHint}，当前将继续分批导入。`);
        await pauseForUI();
      }

      const imported = await processImportSheetInBatches(firstSheet, (processed, total, importedRows) => {
        setStatus(`Excel 分批处理中：${processed}/${total} 行，已入库 ${importedRows} 条...`);
      });
      initSelectionDefaults();
      state.entryPage = 1;
      saveData();
      renderAll();
      const suffix = largeImportHint ? "（本次文件较大，后续建议按学校/班级拆分上传）" : "";
      setStatus(`Excel 导入成功：共处理 ${imported} 条记录。${suffix}`);
    } catch (error) {
      setStatus(`Excel 导入失败：${error.message}`);
    } finally {
      input.value = "";
    }
  };
  reader.readAsArrayBuffer(file);
}

async function processImportSheetInBatches(sheet, onProgress) {
  if (!sheet?.["!ref"]) {
    return 0;
  }

  const range = XLSX.utils.decode_range(sheet["!ref"]);
  if (range.e.r <= range.s.r) {
    return 0;
  }

  const headerRows = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    range: { s: { r: range.s.r, c: range.s.c }, e: { r: range.s.r, c: range.e.c } },
    defval: "",
    blankrows: false,
  });
  const headers = normalizeSheetHeaders(headerRows[0] || []);
  if (!headers.some(Boolean)) {
    throw new Error("未识别到有效表头，请检查模板格式。");
  }

  const totalDataRows = range.e.r - range.s.r;
  const importCache = createImportLookupCache();
  let processedRows = 0;
  let importedTotal = 0;

  for (let rowStart = range.s.r + 1; rowStart <= range.e.r; rowStart += IMPORT_BATCH_SIZE) {
    const rowEnd = Math.min(rowStart + IMPORT_BATCH_SIZE - 1, range.e.r);
    const rows = XLSX.utils.sheet_to_json(sheet, {
      header: headers,
      range: { s: { r: rowStart, c: range.s.c }, e: { r: rowEnd, c: range.e.c } },
      defval: "",
      raw: true,
      blankrows: false,
    });
    importedTotal += processImportRows(rows, importCache);
    processedRows += rowEnd - rowStart + 1;
    onProgress?.(processedRows, totalDataRows, importedTotal);
    await pauseForUI();
  }

  return importedTotal;
}

function processImportRows(rows, cache = null) {
  let count = 0;
  rows.forEach((row) => {
    const schoolName = String(readCell(row, ["school", "学校"]) || "").trim();
    const className = String(readCell(row, ["class", "班级"]) || "").trim();
    const period = normalizePeriod(readCell(row, ["period", "周期", "观察周期"])) || state.selectedPeriod;
    const studentId = String(readCell(row, ["studentId", "学号", "id", "学生ID"]) || "").trim();
    const studentName = String(readCell(row, ["name", "姓名"]) || "").trim();
    const weight = Number(readCell(row, ["weight", "权重"]));
    let hasManualBaseline = false;

    if (!studentId || !studentName) {
      return;
    }

    const school = upsertSchool(schoolName || "未命名学校", cache?.schoolsByName);
    const klass = upsertClass(school, className || "未命名班级", cache?.classesBySchoolAndName);
    const student = upsertStudent(klass, studentId, studentName, cache?.studentsByClassId);

    ensurePeriodData(student, period);
    const record = student.periodData[period];
    if (Number.isFinite(weight)) {
      record.weight = clamp(weight, 0.2, 3);
    }

    EDITABLE_DIMENSIONS.forEach((dimension) => {
      const currentValue = Number(
        readCell(row, [
          dimension.key,
          dimension.label,
          `当前_${dimension.key}`,
          `当前${dimension.label}`,
          `current_${dimension.key}`,
        ])
      );
      if (Number.isFinite(currentValue)) {
        record.current[dimension.key] = clamp(currentValue, 0, 100);
      }

      const baselineValue = Number(
        readCell(row, [
          `基准_${dimension.key}`,
          `baseline_${dimension.key}`,
          `基准${dimension.label}`,
          `baseline${dimension.label}`,
          `期初_${dimension.key}`,
        ])
      );
      if (Number.isFinite(baselineValue)) {
        record.baseline[dimension.key] = clamp(baselineValue, 0, 100);
        hasManualBaseline = true;
      }
    });

    if (hasManualBaseline) {
      record.lockBaseline = true;
    }

    recalcValueAdded(record);
    count += 1;
  });

  return count;
}

function createImportLookupCache() {
  const schoolsByName = new Map();
  const classesBySchoolAndName = new Map();
  const studentsByClassId = new Map();

  state.data.schools.forEach((school) => {
    schoolsByName.set(school.name, school);
    school.classes.forEach((klass) => {
      classesBySchoolAndName.set(`${school.id}::${klass.name}`, klass);
      studentsByClassId.set(
        klass.id,
        new Map(klass.students.map((student) => [student.id, student]))
      );
    });
  });

  return {
    schoolsByName,
    classesBySchoolAndName,
    studentsByClassId,
  };
}

function normalizeSheetHeaders(rawHeaders) {
  const seen = new Map();
  return rawHeaders.map((header, index) => {
    const base = String(header || "").trim() || `__col_${index}`;
    const counter = seen.get(base) || 0;
    seen.set(base, counter + 1);
    return counter ? `${base}_${counter}` : base;
  });
}

function estimateSheetDataRowCount(sheet) {
  if (!sheet?.["!ref"]) {
    return 0;
  }
  const range = XLSX.utils.decode_range(sheet["!ref"]);
  return Math.max(0, range.e.r - range.s.r);
}

function buildLargeImportHint(fileSize, rowCount) {
  const fragments = [];
  if (Number(fileSize) >= LARGE_IMPORT_FILE_BYTES) {
    fragments.push(`文件体积约 ${formatFileSize(fileSize)}`);
  }
  if (Number(rowCount) >= LARGE_IMPORT_ROW_THRESHOLD) {
    fragments.push(`数据量约 ${Number(rowCount).toLocaleString("zh-CN")} 行`);
  }
  if (!fragments.length) {
    return "";
  }
  return `检测到超大导入文件（${fragments.join("，")}），建议拆分上传`;
}

function formatFileSize(bytes) {
  const size = Number(bytes) || 0;
  if (size < 1024) {
    return `${size} B`;
  }
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`;
  }
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function pauseForUI() {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function jumpToStudentEntryPage(studentIdInput) {
  const selectedClass = getClassById(state.selectedClassId);
  if (!selectedClass) {
    setStatus("请先选择班级后再定位学号。");
    return;
  }

  const keyword = String(studentIdInput || "").trim();
  state.entryJumpStudentId = keyword;
  if (!keyword) {
    setStatus("请输入需要定位的学号。");
    return;
  }

  const normalizedKeyword = keyword.toLowerCase();
  const targetIndex = selectedClass.students.findIndex(
    (student) => String(student.id || "").trim().toLowerCase() === normalizedKeyword
  );
  if (targetIndex < 0) {
    setStatus(`未找到学号 ${keyword}，请检查后重试。`);
    return;
  }

  const page = Math.floor(targetIndex / ENTRY_PAGE_SIZE) + 1;
  state.entryPage = page;
  renderEntryTable();
  highlightEntryStudentRow(keyword);
  setStatus(`已定位学号 ${keyword}：第 ${page} 页，第 ${targetIndex + 1} 位学生。`);
}

function highlightEntryStudentRow(studentId) {
  const normalizedId = String(studentId || "").trim().toLowerCase();
  if (!normalizedId) {
    return;
  }

  const row = Array.from(document.querySelectorAll("#entryTableWrap tbody tr[data-student-id]")).find(
    (item) => String(item.dataset.studentId || "").trim().toLowerCase() === normalizedId
  );
  if (!row) {
    return;
  }

  row.classList.add("bg-amber-50");
  row.scrollIntoView({ block: "center", behavior: "smooth" });
  const firstInput = row.querySelector("input[data-field]");
  firstInput?.focus();
  setTimeout(() => {
    row.classList.remove("bg-amber-50");
  }, 1800);
}

function downloadTemplate() {
  const sampleRows = [
    {
      学校: "北城实验学校",
      班级: "七年级1班",
      周期: "半年",
      学号: "S1101",
      姓名: "王明",
      权重: 1,
      科学观念: 72,
      科学思维: 68,
      探究实践: 66,
      态度责任: 76,
      工程设计与创新: 70,
      团队协作与交流: 74,
      跨学科应用: 69,
      基准_科学观念: 65,
      基准_科学思维: 62,
      基准_探究实践: 60,
      基准_态度责任: 70,
      基准_工程设计与创新: 63,
      基准_团队协作与交流: 67,
      基准_跨学科应用: 61,
    },
    {
      学校: "北城实验学校",
      班级: "七年级1班",
      周期: "一年",
      学号: "S1102",
      姓名: "李华",
      权重: 1.2,
      科学观念: 78,
      科学思维: 75,
      探究实践: 72,
      态度责任: 80,
      工程设计与创新: 76,
      团队协作与交流: 79,
      跨学科应用: 74,
      基准_科学观念: 71,
      基准_科学思维: 70,
      基准_探究实践: 68,
      基准_态度责任: 75,
      基准_工程设计与创新: 70,
      基准_团队协作与交流: 73,
      基准_跨学科应用: 69,
    },
  ];

  const workbook = XLSX.utils.book_new();
  const worksheet = XLSX.utils.json_to_sheet(sampleRows);
  XLSX.utils.book_append_sheet(workbook, worksheet, "学生素养模板");
  XLSX.writeFile(workbook, "学生素养评价导入模板.xlsx");
  setStatus("模板已下载，可直接填报并导入。");
}

function exportChartImage() {
  if (!chartInstance) {
    setStatus("图表尚未初始化。");
    return;
  }

  const dataUrl = chartInstance.getDataURL({
    type: "png",
    pixelRatio: 2,
    backgroundColor: "#ffffff",
  });
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = `学生素养雷达图_${Date.now()}.png`;
  link.click();
}

function renderChartAndMetrics() {
  const chartTarget = document.getElementById("radarChart");
  if (!chartInstance) {
    chartInstance = echarts.init(chartTarget);
  }

  const optionBundle = buildChartOptionByMode();
  chartInstance.setOption(optionBundle.option, true);
  renderMetrics(optionBundle.metrics);
  document.getElementById("aiSuggestion").value = optionBundle.suggestion;
}

function buildChartOptionByMode() {
  if (state.viewMode === "personal") {
    return buildPersonalOption();
  }
  if (state.viewMode === "class") {
    return buildClassOption();
  }
  if (state.viewMode === "classCompare") {
    return buildClassCompareOption();
  }
  return buildSchoolCompareOption();
}

function buildPersonalOption() {
  const student = getStudentById(state.selectedStudentId);
  if (!student) {
    return emptyChartBundle("请先选择学生");
  }
  ensurePeriodData(student, state.selectedPeriod);
  const record = student.periodData[state.selectedPeriod];
  const baseline = vectorFromScoreMap(record.baseline);
  const current = vectorFromScoreMap(record.current);

  const metrics = buildMetrics({
    title: `个人视图：${student.name}`,
    baselineVec: baseline,
    currentVec: current,
    valueAddedRaw: record.valueAddedRaw,
  });

  const suggestion = buildSuggestionText(
    `${student.name}（${getPeriodLabel(state.selectedPeriod)}）`,
    current
  );

  return {
    option: radarOption({
      title: `${student.name} 增值对比雷达图`,
      legend: ["基准水平线", "当前水平线"],
      series: [
        { name: "基准水平线", value: baseline, color: COLORS[2], areaOpacity: 0.08 },
        { name: "当前水平线", value: current, color: COLORS[0], areaOpacity: 0.25 },
      ],
    }),
    metrics,
    suggestion,
  };
}

function buildClassOption() {
  const klass = getClassById(state.selectedClassId);
  if (!klass) {
    return emptyChartBundle("请先选择班级");
  }
  const students = klass.students;
  const baseline = averageVector(students, state.selectedPeriod, "baseline");
  const current = averageVector(students, state.selectedPeriod, "current");
  const valueAddedRaw = averageValueAddedRaw(students, state.selectedPeriod);

  const metrics = buildMetrics({
    title: `班级视图：${klass.name}`,
    baselineVec: baseline,
    currentVec: current,
    valueAddedRaw,
  });

  const suggestion = buildSuggestionText(`${klass.name}（班级均值）`, current);

  return {
    option: radarOption({
      title: `${klass.name}（N=${students.length}）班级均值增值雷达图`,
      legend: ["班级基准均值", "班级当前均值"],
      series: [
        { name: "班级基准均值", value: baseline, color: COLORS[4], areaOpacity: 0.08 },
        { name: "班级当前均值", value: current, color: COLORS[1], areaOpacity: 0.2 },
      ],
    }),
    metrics,
    suggestion,
  };
}

function buildClassCompareOption() {
  let selected = state.classCompareIds.slice(0, 5).map((id) => getClassById(id)).filter(Boolean);
  if (selected.length < 2) {
    selected = getAllClasses()
      .slice(0, 2)
      .map((item) => getClassById(item.id))
      .filter(Boolean);
  }

  const series = selected.map((klass, index) => ({
    name: `${klass.schoolName} / ${klass.name}`,
    value: averageVector(klass.students, state.selectedPeriod, "current"),
    color: COLORS[index % COLORS.length],
    areaOpacity: 0.08,
  }));

  const mergedVectors = series.map((item) => item.value);
  const currentAvg = averageFromVectors(mergedVectors);
  const metrics = {
    title: `班级对比：${selected.length} 个班级`,
    period: getPeriodLabel(state.selectedPeriod),
    baselineMean: "-",
    currentMean: average(excludeValueAdded(currentAvg)).toFixed(1),
    netGain: "-",
    valueAddedRaw: "-",
  };
  const suggestion = buildSuggestionText("班级对比（整体均值）", currentAvg);

  return {
    option: radarOption({
      title: "班级横向对比雷达图",
      legend: series.map((item) => item.name),
      series,
    }),
    metrics,
    suggestion,
  };
}

function buildSchoolCompareOption() {
  let selected = state.schoolCompareIds.map((id) => getSchoolById(id)).filter(Boolean);
  if (selected.length < 1) {
    selected = state.data.schools.slice(0, 2);
  }

  const series = selected.map((school, index) => ({
    name: school.name,
    value: averageVectorBySchool(school, state.selectedPeriod, "current"),
    color: COLORS[index % COLORS.length],
    areaOpacity: 0.08,
  }));

  const mergedVectors = series.map((item) => item.value);
  const currentAvg = averageFromVectors(mergedVectors);
  const metrics = {
    title: `学校对比：${selected.length} 所学校`,
    period: getPeriodLabel(state.selectedPeriod),
    baselineMean: "-",
    currentMean: average(excludeValueAdded(currentAvg)).toFixed(1),
    netGain: "-",
    valueAddedRaw: "-",
  };
  const suggestion = buildSuggestionText("学校对比（整体均值）", currentAvg);

  return {
    option: radarOption({
      title: "学校间素养均值对比雷达图",
      legend: series.map((item) => item.name),
      series,
    }),
    metrics,
    suggestion,
  };
}

function emptyChartBundle(message) {
  return {
    option: {
      title: {
        text: message,
        left: "center",
        top: "middle",
        textStyle: { color: "#64748b", fontSize: 16 },
      },
    },
    metrics: {
      title: "暂无数据",
      period: getPeriodLabel(state.selectedPeriod),
      baselineMean: "-",
      currentMean: "-",
      netGain: "-",
      valueAddedRaw: "-",
    },
    suggestion: "请先完善筛选条件或导入学生数据后查看诊断建议。",
  };
}

function radarOption({ title, legend, series }) {
  return {
    title: {
      text: title,
      left: "center",
      textStyle: {
        fontSize: 16,
        fontWeight: 600,
      },
    },
    tooltip: {
      trigger: "item",
      formatter: (params) => {
        const values = params.value || [];
        const lines = [`<strong>${params.seriesName}</strong>`];
        DIMENSIONS.forEach((dimension, index) => {
          const value = Number(values[index] || 0).toFixed(1);
          const tip = quickDimensionTip(dimension, Number(values[index] || 0));
          lines.push(`${dimension.label}：${value} 分（${tip}）`);
        });
        return lines.join("<br/>");
      },
    },
    legend: {
      top: 30,
      data: legend,
      itemGap: 10,
    },
    toolbox: {
      right: 20,
      feature: {
        saveAsImage: {},
      },
    },
    radar: {
      radius: "65%",
      center: ["50%", "56%"],
      splitNumber: 5,
      axisName: {
        color: "#334155",
        fontSize: 12,
      },
      splitArea: {
        areaStyle: {
          color: ["#f8fafc", "#f1f5f9"],
        },
      },
      indicator: DIMENSIONS.map((dimension) => ({
        name: dimension.label,
        max: 100,
        min: 0,
      })),
    },
    series: [
      {
        type: "radar",
        data: series.map((item) => ({
          value: item.value.map((value) => round(value, 1)),
          name: item.name,
          lineStyle: { color: item.color, width: 2 },
          areaStyle: { color: item.color, opacity: item.areaOpacity ?? 0.1 },
          symbol: "circle",
          symbolSize: 5,
        })),
      },
    ],
  };
}

function buildMetrics({ title, baselineVec, currentVec, valueAddedRaw }) {
  const baselineMean = average(excludeValueAdded(baselineVec));
  const currentMean = average(excludeValueAdded(currentVec));
  return {
    title,
    period: getPeriodLabel(state.selectedPeriod),
    baselineMean: baselineMean.toFixed(1),
    currentMean: currentMean.toFixed(1),
    netGain: (currentMean - baselineMean).toFixed(1),
    valueAddedRaw: `${round(valueAddedRaw, 2)}（归一化：${round(currentVec[4], 1)}）`,
  };
}

function renderMetrics(metrics) {
  const cards = [
    { label: "当前分析对象", value: metrics.title },
    { label: "观察周期", value: metrics.period },
    { label: "基准均分 / 当前均分", value: `${metrics.baselineMean} / ${metrics.currentMean}` },
    { label: "净增长 / 增值成长度", value: `${metrics.netGain} / ${metrics.valueAddedRaw}` },
  ];
  const container = document.getElementById("metricsCards");
  container.innerHTML = cards
    .map(
      (item) => `
      <div class="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        <p class="text-xs text-slate-500">${item.label}</p>
        <p class="mt-1 text-sm font-semibold text-slate-800">${item.value}</p>
      </div>
    `
    )
    .join("");
}

function buildSuggestionText(targetName, vector) {
  const ranked = DIMENSIONS.filter((item) => item.key !== VALUE_ADDED_KEY)
    .map((dimension, index) => {
      const dimIndex = DIMENSIONS.findIndex((item) => item.key === dimension.key);
      return {
        dimension,
        score: Number(vector[dimIndex] || 0),
      };
    })
    .sort((a, b) => a.score - b.score);

  const weakest = ranked.slice(0, 2);
  const strongest = ranked.slice(-2).reverse();
  const valueAddedScore = Number(vector[4] || 0);
  const valueAddedRemark =
    valueAddedScore >= 55
      ? "本周期增值成长度处于积极区间，可继续保持高质量学习投入。"
      : "本周期增值成长度偏弱，建议增加个性化支架与过程性反馈。";

  return [
    `【对象】${targetName}`,
    `【诊断】低分维度为：${weakest.map((item) => `${item.dimension.label}（${item.score.toFixed(1)}）`).join("、")}。`,
    `【改进建议1】${weakest[0]?.dimension.adviceLow || "建议持续监测低分维度。"} `,
    `【改进建议2】${weakest[1]?.dimension.adviceLow || "建议结合课堂表现补充证据链。"} `,
    `【优势维度】${strongest.map((item) => `${item.dimension.label}（${item.score.toFixed(1)}）`).join("、")}。`,
    `【增值评价】${valueAddedRemark}`,
  ].join("\n");
}

function quickDimensionTip(dimension, score) {
  if (score >= 80) {
    return "优势";
  }
  if (score >= 60) {
    return "稳步发展";
  }
  return `待提升：${dimension.label}`;
}

function vectorFromScoreMap(scoreMap) {
  return DIMENSIONS.map((dimension) => Number(scoreMap[dimension.key] || 0));
}

function averageVector(students, periodKey, scoreType) {
  if (!students.length) {
    return Array.from({ length: DIMENSIONS.length }).map(() => 0);
  }
  const matrix = students.map((student) => {
    ensurePeriodData(student, periodKey);
    const map = student.periodData[periodKey][scoreType];
    return vectorFromScoreMap(map);
  });
  return averageFromVectors(matrix);
}

function averageVectorBySchool(school, periodKey, scoreType) {
  const accumulator = Array.from({ length: DIMENSIONS.length }).map(() => 0);
  let count = 0;

  school.classes.forEach((klass) => {
    klass.students.forEach((student) => {
      ensurePeriodData(student, periodKey);
      const vector = vectorFromScoreMap(student.periodData[periodKey][scoreType]);
      vector.forEach((value, index) => {
        accumulator[index] += Number(value || 0);
      });
      count += 1;
    });
  });

  if (!count) {
    return Array.from({ length: DIMENSIONS.length }).map(() => 0);
  }
  return accumulator.map((sum) => sum / count);
}

function averageFromVectors(vectors) {
  if (!vectors.length) {
    return Array.from({ length: DIMENSIONS.length }).map(() => 0);
  }
  const accumulator = Array.from({ length: DIMENSIONS.length }).map(() => 0);
  vectors.forEach((vector) => {
    vector.forEach((value, index) => {
      accumulator[index] += Number(value || 0);
    });
  });
  return accumulator.map((sum) => sum / vectors.length);
}

function averageValueAddedRaw(students, periodKey) {
  if (!students.length) {
    return 0;
  }
  const total = students.reduce((sum, student) => {
    ensurePeriodData(student, periodKey);
    return sum + Number(student.periodData[periodKey].valueAddedRaw || 0);
  }, 0);
  return total / students.length;
}

function averageOfDimensions(scoreMap, keys) {
  const values = keys.map((key) => Number(scoreMap[key] || 0));
  return average(values);
}

function excludeValueAdded(vector) {
  return vector.filter((_, index) => DIMENSIONS[index].key !== VALUE_ADDED_KEY);
}

function ensureSelectedClassAndStudent() {
  const school = getSchoolById(state.selectedSchoolId);
  if (!school?.classes?.length) {
    state.selectedClassId = "";
    state.selectedStudentId = "";
    return;
  }
  if (!school.classes.find((klass) => klass.id === state.selectedClassId)) {
    state.selectedClassId = school.classes[0].id;
  }
  ensureSelectedStudent();
}

function ensureSelectedStudent() {
  const klass = getClassById(state.selectedClassId);
  if (!klass?.students?.length) {
    state.selectedStudentId = "";
    return;
  }
  if (!klass.students.find((student) => student.id === state.selectedStudentId)) {
    state.selectedStudentId = klass.students[0].id;
  }
}

function getSchoolById(schoolId) {
  return state.data.schools.find((school) => school.id === schoolId);
}

function getClassById(classId) {
  for (const school of state.data.schools) {
    const matched = school.classes.find((klass) => klass.id === classId);
    if (matched) {
      return { ...matched, schoolName: school.name, schoolId: school.id };
    }
  }
  return null;
}

function getStudentById(studentId) {
  for (const school of state.data.schools) {
    for (const klass of school.classes) {
      const student = klass.students.find((item) => item.id === studentId);
      if (student) {
        return student;
      }
    }
  }
  return null;
}

function getAllClasses() {
  const result = [];
  state.data.schools.forEach((school) => {
    school.classes.forEach((klass) => {
      result.push({
        id: klass.id,
        className: klass.name,
        schoolName: school.name,
      });
    });
  });
  return result;
}

function upsertSchool(name, schoolMap = null) {
  if (schoolMap?.has(name)) {
    return schoolMap.get(name);
  }

  let school = state.data.schools.find((item) => item.name === name);
  if (!school) {
    school = {
      id: `school-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      name,
      classes: [],
    };
    state.data.schools.push(school);
  }
  schoolMap?.set(name, school);
  return school;
}

function upsertClass(school, className, classMap = null) {
  const cacheKey = `${school.id}::${className}`;
  if (classMap?.has(cacheKey)) {
    return classMap.get(cacheKey);
  }

  let klass = school.classes.find((item) => item.name === className);
  if (!klass) {
    klass = {
      id: `${school.id}-class-${school.classes.length + 1}-${Math.floor(Math.random() * 999)}`,
      name: className,
      students: [],
    };
    school.classes.push(klass);
  }
  classMap?.set(cacheKey, klass);
  return klass;
}

function upsertStudent(klass, studentId, studentName, studentsByClassId = null) {
  let classStudentMap = null;
  if (studentsByClassId) {
    classStudentMap = studentsByClassId.get(klass.id);
    if (!classStudentMap) {
      classStudentMap = new Map(klass.students.map((student) => [student.id, student]));
      studentsByClassId.set(klass.id, classStudentMap);
    }
    if (classStudentMap.has(studentId)) {
      const cachedStudent = classStudentMap.get(studentId);
      cachedStudent.name = studentName;
      return cachedStudent;
    }
  }

  let student = klass.students.find((item) => item.id === studentId);
  if (!student) {
    student = {
      id: studentId,
      name: studentName,
      periodData: {},
    };
    klass.students.push(student);
    classStudentMap?.set(studentId, student);
  } else {
    student.name = studentName;
    classStudentMap?.set(studentId, student);
  }
  return student;
}

function normalizePeriod(value) {
  const key = String(value || "").trim();
  return PERIOD_ALIAS[key] || null;
}

function readCell(row, candidates) {
  for (const key of candidates) {
    if (Object.prototype.hasOwnProperty.call(row, key) && row[key] !== "") {
      return row[key];
    }
  }
  return "";
}

function getPeriodLabel(periodKey) {
  return PERIODS.find((item) => item.key === periodKey)?.label || periodKey;
}

function setStatus(text) {
  document.getElementById("statusText").textContent = text;
}

function clamp(value, min, max) {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

function average(values) {
  if (!values.length) {
    return 0;
  }
  return values.reduce((sum, value) => sum + Number(value || 0), 0) / values.length;
}

function round(value, digits = 1) {
  const factor = 10 ** digits;
  return Math.round(Number(value || 0) * factor) / factor;
}
