/* ----------------------------------------------------------
   GLOBALS
---------------------------------------------------------- */
let dataTable = null;

/* Escape HTML to prevent injection */
function htmlEscape(str) {
  return String(str || '')
    .replaceAll('&amp;', '&amp;amp;')
    .replaceAll('&lt;', '&amp;lt;')
    .replaceAll('&gt;', '&amp;gt;')
    .replaceAll('"', '&amp;quot;')
    .replaceAll("'", '&amp;#39;');
}

/* Local timestamp formatter */
function fmtTs(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (isNaN(d)) return ts;
  const dd = String(d.getDate()).padStart(2, '0');
  const MMM = d.toLocaleString(undefined, { month: 'short' });
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${dd}-${MMM}-${yyyy} ${hh}:${mm}`;
}

/* Collect filters */
function getFilters(extra = {}) {
  return Object.assign({
    skills: ($('#skillFilter').val() || []).join(','),
    exp_min: $('#expMin').val() || '',
    location: $('#locationFilter').val() || '',
    preset_status: $('#presetStatus').val() || ''
  }, extra);
}

/* ----------------------------------------------------------
   DARK MODE
---------------------------------------------------------- */
const THEME_KEY = 'bench_theme';

function setTheme(theme) {
  document.documentElement.setAttribute('data-bs-theme', theme);
  localStorage.setItem(THEME_KEY, theme);
  if (dataTable) dataTable.columns.adjust().draw(false);
}

function initTheme() {
  let saved = localStorage.getItem(THEME_KEY);
  if (!saved) {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    saved = prefersDark ? 'dark' : 'light';
  }
  setTheme(saved);
  const toggle = document.getElementById('darkModeSwitch');
  if (toggle) toggle.checked = (saved === 'dark');
}

$(document).ready(function () {
  initTheme();
  $('#darkModeSwitch').on('change', function () {
    setTheme(this.checked ? 'dark' : 'light');
  });
});

/* ----------------------------------------------------------
   LOAD UNIQUE LOCATIONS
---------------------------------------------------------- */
function loadLocationsForCurrentPreset() {
  const params = Object.assign({}, getFilters(), {
    scope: 'live',
    length: -1,
    start: 0,
    draw: 1
  });

  $.getJSON('/api/employees_ss', params, function (resp) {
    const set1 = new Set();
    if (resp.data && resp.data.length) {
      resp.data.forEach(r => {
        const loc = (r['Location'] || '').trim();
        if (loc) set1.add(loc);
      });
    }

    const $loc = $('#locationFilter');
    $loc.empty().append(`<option value="">All</option>`);
    Array.from(set1).sort().forEach(v => {
      $loc.append(`<option value="${htmlEscape(v)}">${htmlEscape(v)}</option>`);
    });
  });
}

/* ----------------------------------------------------------
   NEW: INLINE SAVE HELPER
---------------------------------------------------------- */
function saveInlineEdit(row, field, value) {

  // Identify keys from REAL columns (never _key_emp)
  const empId =
    row["Emp Id"] || row["Employee Id"] || row["Id"] || "";

  const name =
    row["Name"] || row["Emp Name"] || row["Employee Name"] || "";

  const am =
    row["AM Name"] || row["AM"] || row["AM Manager"] || "";

  if (!empId && (!name || !am)) {
    alert("Cannot update: Missing identifiers");
    return Promise.reject();
  }

  const payload = {
    emp_id: empId,
    name: name,
    am_name: am,
    fields: {}
  };

  payload.fields[field] = value;

  return $.ajax({
    url: "/api/update_fields",
    method: "POST",
    contentType: "application/json",
    data: JSON.stringify(payload)
  });
}


/* ----------------------------------------------------------
   INIT ALL CANDIDATES
---------------------------------------------------------- */
function initAllCandidatesServerSide() {

  if ($('#skillFilter').length && !$('#skillFilter').hasClass('select2-inited')) {
    $('#skillFilter').addClass('select2-inited').select2({
      tags: true,
      placeholder: 'Type skills and press Enter',
      width: '100%'
    });
  }

  $.getJSON('/api/columns?scope=live', function (cols) {

    const DEFAULTS = [
      'Emp Id', 'Name', 'TCS Exp', 'Grade', 'Skillset', 'Status'
    ];

    ['Status', 'Comments', 'Evaluated by', 'Updated At'].forEach(c => {
      if (!cols.includes(c)) cols.push(c);
    });

    const defaultExisting = DEFAULTS.filter(c => cols.includes(c));
    const rest = cols.filter(c => !defaultExisting.includes(c));
    const headerBase = defaultExisting.concat(rest);

    const headerRow = $('#listHeaderRow');
    headerRow.empty();
    headerBase.forEach(c => headerRow.append(`<th>${htmlEscape(c)}</th>`));
    headerRow.append(`<th>Actions</th>`);

    /* Manage Columns panel (unchanged) */
    const $panel = $('#manageColsContainer');
    $panel.empty();
    cols.forEach((colName, idx) => {
      const safe = htmlEscape(colName);
      const checked = defaultExisting.includes(colName) ? 'checked' : '';
      const id = 'mc_' + idx;

      $panel.append(`
        <div class="form-check d-flex align-items-center">
          <input class="form-check-input me-2 mc-item" type="checkbox"
                 id="${id}" data-col="${safe}" ${checked}>
          <label class="form-check-label flex-grow-1" for="${id}">
            ${safe}
          </label>
        </div>
      `);
    });

    $('#btnResetCols').off('click').on('click', function () {
      $('.mc-item').each(function () {
        $(this).prop('checked', defaultExisting.includes($(this).attr('data-col')));
      });
      applyManageColumnsVisibility(headerBase, defaultExisting);
    });

    loadLocationsForCurrentPreset();

    /* ----------------------------------------------------------
       DATATABLE COLUMNS (Original + NEW inline edit)
    ---------------------------------------------------------- */
    const dtCols = headerBase.map(c => ({
      data: c,
      name: c,
      visible: defaultExisting.includes(c),

      render: function (value, type, row) {

        // ⭐ NEW FEATURE: Inline edit when empty
        if (!value || String(value).trim() === "") {
          return `<input type="text"
                     class="form-control form-control-sm inline-edit"
                     data-field="${htmlEscape(c)}"
                     placeholder="Enter ${htmlEscape(c)}">`;
        }

        return htmlEscape(value);
      }
    }));


    /* ----------------------------------------------------------
       ACTIONS COLUMN (your original unchanged code)
    ---------------------------------------------------------- */
    dtCols.push({
      data: null,
      orderable: false,
      searchable: false,
      visible: true,
      render: function (row) {
        const status = (row['Status'] || '').trim();
        const comments = row['Comments'] || '';
        const evalBy = row['Evaluated by'] || '';
        const stamp = row['Updated At'] || '';

        let badge = '';
        const sLower = status.toLowerCase();

        if (sLower === 'selected') {
          badge = `<span class="badge bg-success me-2">Completed validation — ${fmtTs(stamp)}</span>`;
        } else if (sLower === 'rejected') {
          badge = `<span class="badge bg-danger me-2">Rejected — ${fmtTs(stamp)}</span>`;
        } else if (sLower === 'In Progress') {
          badge = `<span class="badge bg-warning me-2">In progress — ${fmtTs(stamp)}</span>`;
        }else if (sLower === 'On Hold') {
          badge = `<span class="badge bg-info me-2">On hold — ${fmtTs(stamp)}</span>`;
        }

        const opts = ['', 'Selected', 'Rejected', 'In Progress', 'On Hold'];
        const optHtml = opts.map(o =>
          `<option value="${o}" ${o === status ? 'selected' : ''}>${o}</option>`
        ).join('');

        return `
          <div class="d-flex align-items-center">
            ${badge}
            <div class="dropdown">
              <button class="btn btn-sm btn-outline-secondary dropdown-toggle" data-bs-toggle="dropdown">
                ${status ? 'Edit' : 'Update'}
              </button>
              <div class="dropdown-menu p-3" style="min-width:250px;">
                <label class="form-label mb-1">Status</label>
                <select class="form-select form-select-sm upd-status">${optHtml}</select>

                <label class="form-label mb-1 mt-2">Evaluated by</label>
                <textarea class="form-control form-control-sm upd-eval">${htmlEscape(evalBy)}</textarea>

                <label class="form-label mb-1 mt-2">Comments</label>
                <textarea class="form-control form-control-sm upd-comments">${htmlEscape(comments)}</textarea>

                <button class="btn btn-success btn-sm upd-update mt-3">Update</button>
              </div>
            </div>
          </div>
        `;
      }
    });

    /* Destroy previous table */
    if (dataTable) {
      dataTable.clear().destroy();
      dataTable = null;
    }


    /* ----------------------------------------------------------
       DATATABLE INITIALIZATION (unchanged)
    ---------------------------------------------------------- */
    dataTable = $('#employeeTable').DataTable({
      serverSide: true,
      processing: true,
      deferRender: true,
      dom: 'Btip',
      pageLength: 10,

      buttons: [
        {
          extend: 'csvHtml5',
          text: '<i class="bi bi-download me-1"></i> CSV',
          className: 'btn btn-csv',
          title: 'export_' + new Date().toISOString().replace(/[:.]/g, '-')
        },
        {
          extend: 'excelHtml5',
          text: '<i class="bi bi-file-earmark-excel me-1"></i> Excel',
          className: 'btn btn-excel',
          title: 'export_' + new Date().toISOString().replace(/[:.]/g, '-')
        }
      ],

      ajax: function (data, callback) {
        const params = Object.assign({}, getFilters(), {
          draw: data.draw,
          start: data.start,
          length: data.length
        });
        $.getJSON('/api/employees_ss', params, function (resp) {
          callback(resp);
        });
      },

      columns: dtCols,
      order: [[0, 'asc']],

      createdRow: function (row, data) {
        const s = (data['Status'] || '').toLowerCase();
        $(row).removeClass(
          'status-selected status-rejected status-in-progress status-on-hold'
        );

        if (s === 'selected') $(row).addClass('status-selected');
        if (s === 'rejected') $(row).addClass('status-rejected');
        if (s === 'in progress') $(row).addClass('status-in-progress');
        if (s === 'on hold') $(row).addClass('status-on-hold');
      },

      initComplete: function () {
        $('.mc-item').on('change', function () {
          const visibleList = [];
          $('.mc-item:checked').each(function () {
            visibleList.push($(this).data('col'));
          });
          applyManageColumnsVisibility(headerBase, visibleList);
        });
      }
    });


    /* ----------------------------------------------------------
       NEW: INLINE EDIT BLUR HANDLER
    ---------------------------------------------------------- */
      $('#employeeTable tbody').on('blur', '.inline-edit', function () {
  const tr = $(this).closest('tr');
  const row = dataTable.row(tr).data();

  const field = $(this).data('field');
  const newValue = $(this).val().trim();
  if (!newValue) return;

  // ⭐ Convert identifiers to STRING always
  const empId = String(
      row["Emp Id"] || row["Employee Id"] || row["Id"] || ""
  );

  const name = String(
      row["Name"] || row["Emp Name"] || row["Employee Name"] || ""
  );

  const am = String(
      row["AM Name"] || row["AM"] || row["AM Manager"] || ""
  );

  const payload = {
    emp_id: empId,
    name: name,
    am_name: am,
    fields: {}
  };
  payload.fields[field] = newValue;

  $.ajax({
    url: '/api/update_fields',
    method: 'POST',
    contentType: 'application/json',
    data: JSON.stringify(payload),
    success: () => dataTable.ajax.reload(null, false),
    error: () => alert("Update failed")
  });
});

    /* ----------------------------------------------------------
       ORIGINAL UPDATE HANDLER (unchanged)
    ---------------------------------------------------------- */
    $('#employeeTable tbody').on('click', '.upd-update', function () {
      const tr = $(this).closest('tr');
      const row = dataTable.row(tr).data();
      const btn = $(this);

      btn.prop('disabled', true)
        .html('<span class="spinner-border spinner-border-sm me-1"></span> Updating');

      const payload = {
        emp_id: row['_key_emp'] || row['Emp Id'],
        name: row['_key_name'] || row['Name'],
        am_name: row['_key_am'] || row['AM Name'],
        fields: {
          'Status': tr.find('.upd-status').val(),
          'Comments': tr.find('.upd-comments').val(),
          'Evaluated by': tr.find('.upd-eval').val()
        }
      };

      $.ajax({
        url: '/api/update_fields',
        method: 'POST',
        contentType: 'application/json',
        data: JSON.stringify(payload),
        success: function () {
          tr.find('.dropdown-toggle').dropdown('hide');
          dataTable.ajax.reload(null, false);
        },
        error: function () {
          alert('Update failed');
        },
        complete: function () {
          btn.prop('disabled', false).html('Update');
        }
      });
    });

  });
}


/* ----------------------------------------------------------
   MANAGE COLUMNS VISIBILITY
---------------------------------------------------------- */
function applyManageColumnsVisibility(columnsOrder, visibleList) {
  const dt = $('#employeeTable').DataTable();
  const set = new Set(visibleList);

  dt.columns().every(function (idx) {
    if (idx === columnsOrder.length) return; // Actions always visible
    const colName = columnsOrder[idx];
    this.visible(set.has(colName));
  });
}


/* ----------------------------------------------------------
   ANALYSIS TAB ACTIONS
---------------------------------------------------------- */
function refreshAnalysisStats() {
  $.getJSON('/api/analysis_kpi', function (k) {
    $('#stagingStats').text('Staging: ' + (k.staging_rows || 0) + ' rows');
    $('#dedupInfo').text('Duplicates removed: ' + (k.dedup_removed || 0));
    $('#liveStats').text('Published: ' + (k.published_display || 0) + ' rows');
  });
}

$(document).ready(function () {

  const page = $('body').attr('data-page');

  if (page === 'list') {
    setTimeout(() => initAllCandidatesServerSide(), 0);

    $('#applyFilters').on('click', function () {
      if (dataTable) dataTable.ajax.reload(null, false);
    });

    $('#clearFilters').on('click', function () {
      $('#skillFilter').val(null).trigger('change');
      $('#expMin').val('');
      $('#locationFilter').val('');
      dataTable.ajax.reload(null, false);
    });
  }

  /* ANALYSIS PAGE */
  if (page === 'analysis') {
    refreshAnalysisStats();

    $('#btnUpload').on('click', function () {
      const f = $('#uploadFile')[0];
      if (!f.files || !f.files[0]) {
        $('#opMsg').html('<div class="alert alert-warning">Choose a file.</div>');
        return;
      }

      const fd = new FormData();
      fd.append('file', f.files[0]);

      $('#opMsg').html('<div class="alert alert-info">Uploading…</div>');

      $.ajax({
        url: '/api/upload',
        method: 'POST',
        data: fd,
        processData: false,
        contentType: false,
        success: function () {
          refreshAnalysisStats();
          $('#opMsg').empty();
        },
        error: function (xhr) {
          const msg = (xhr.responseJSON && xhr.responseJSON.message) || 'Upload failed';
          $('#opMsg').html('<div class="alert alert-danger">' + msg + '</div>');
        }
      });
    });


    /* DEDUP BUTTON */
    $('#btnDedup').on('click', function () {

      $('#opMsg').html(`
        <div style="max-width: 260px; padding: 8px 12px;"
         class="alert alert-info">
          <div id="dedupStatusText" style="font-size: 0.8rem;">
            Starting duplicate removal…
          </div>
          <div class="progress mt-2" style="height: 10px; width: 150px;">
            <div id="dedupProgressBar" 
                 class="progress-bar progress-bar-striped progress-bar-animated bg-primary" 
                 role="progressbar" 
                 style="width: 0%">
            </div>
          </div>
        </div>
      `);

      let progressTimer = setInterval(() => {
        $.getJSON('/api/dedup_progress', function (p) {

          if (p.total > 0) {
            let percent = Math.floor((p.scanned / p.total) * 100);

            $('#dedupProgressBar').css('width', percent + '%');

            $('#dedupStatusText').text(
                 `Scanning ${p.scanned} of ${p.total} rows (${percent}%) — removed ${p.removed}`
              );
          }

          if (p.done) {
            clearInterval(progressTimer);

            $('#dedupProgressBar')
              .removeClass('progress-bar-animated bg-primary')
              .addClass('bg-success')
              .css('width', '100%');

            $('#dedupStatusText').text(
              `Completed — removed ${p.removed} duplicates`
            );

            refreshAnalysisStats();
          }
        });
      }, 200);

      $.post('/api/deduplicate', {}, function () {
      }).fail(function (xhr) {
        clearInterval(progressTimer);
        const msg = (xhr.responseJSON && xhr.responseJSON.message) || 'Failed to deduplicate';
        $('#dedupStatusText').text(msg);
      });
    });


    /* PUSH BUTTON */
    $('#btnPush').on('click', function () {
      $('#opMsg').html('<div class="alert alert-info">Publishing…</div>');
      $.post('/api/push', {}, function () {
        refreshAnalysisStats();
        $('#opMsg').empty();
        setTimeout(() => {
          window.location.href = '/all?ts=' + Date.now();
        }, 500);
      }).fail(function (xhr) {
        const msg = (xhr.responseJSON && xhr.responseJSON.message) || 'Failed to publish';
        $('#opMsg').html('<div class="alert alert-danger">' + msg + '</div>');
      });
    });

  }
});
