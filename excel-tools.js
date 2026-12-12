// excel-tools.js

class ExcelService {
    static async importStudents(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const data = new Uint8Array(e.target.result);
                    const workbook = XLSX.read(data, { type: 'array' });
                    const firstSheetName = workbook.SheetNames[0];
                    const worksheet = workbook.Sheets[firstSheetName];
                    const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
                    
                    if (jsonData.length === 0) {
                        return resolve([]);
                    }

                    const students = [];
                    // Skip header row usually index 0
                    for(let i = 1; i < jsonData.length; i++) {
                        const row = jsonData[i];
                        if (row && row.length > 0) {
                            // Try to find the name in the first two columns (incase they have seq number in first)
                            let name = row[0];
                            if (row.length > 1 && typeof row[1] === 'string' && row[1].trim() !== '') {
                                // If second column has string, it's likely the name and first is sequence
                                name = row[1];
                            }
                            
                            if (name) {
                                students.push({
                                    id: `STU-${Date.now()}-${String(i).padStart(4, '0')}`,
                                    name: String(name).trim()
                                });
                            }
                        }
                    }
                    resolve(students);
                } catch (err) {
                    reject(err);
                }
            };
            reader.onerror = (err) => reject(err);
            reader.readAsArrayBuffer(file);
        });
    }

    static exportToExcel(students, allAttendance) {
        let dates = Object.keys(allAttendance).sort();
        let headers = ['التسلسل', 'اسم الطالب', 'إجمالي الغيابات', 'حالة الطالب', 'الغيابات بعذر', ...dates];
        
        let exportData = [headers];
        
        students.forEach((student, index) => {
            let absenceCount = 0;
            let excusedCount = 0;
            
            let row = [index + 1, student.name];
            
            let attendanceStatuses = [];
            dates.forEach(date => {
                const status = allAttendance[date] && allAttendance[date][student.id];
                let statusText = 'لم يسجل';
                if (status === 'present') statusText = 'حاضر';
                else if (status === 'absent') { statusText = 'غائب'; absenceCount++; }
                else if (status === 'excused') { statusText = 'مجاز'; excusedCount++; }
                else if (status === true) { statusText = 'حاضر'; } // legacy boolean compatibility
                else if (status === false) { statusText = 'غائب'; absenceCount++; }
                
                attendanceStatuses.push(statusText);
            });
            
            const warningLimit = (typeof WARNING_THRESHOLD !== 'undefined') ? WARNING_THRESHOLD : 3;
            let status = absenceCount >= warningLimit ? 'إنذار' : 'منتظم';
            
            row.push(absenceCount);
            row.push(status);
            row.push(excusedCount);
            row = row.concat(attendanceStatuses);
            
            exportData.push(row);
        });
        
        const ws = XLSX.utils.aoa_to_sheet(exportData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "تقرير الحضور");
        
        XLSX.writeFile(wb, `تقرير_الحضور_${new Date().toISOString().split('T')[0]}.xlsx`);
    }

    static exportToGoogleSheets(students, allAttendance, customUrl = '') {
        let dates = Object.keys(allAttendance).sort();
        let headers = ['التسلسل', 'اسم الطالب', 'الحضور', 'إجمالي الغيابات', 'حالة الطالب', 'الأعذار', ...dates];
        
        let tsvLines = [headers.join('\t')];
        
        let html = '<table border="1" style="border-collapse: collapse; font-family: sans-serif;">';
        html += '<thead><tr>';
        headers.forEach(h => html += `<th style="background-color: #f3f4f6; font-weight: bold; padding: 8px;">${h}</th>`);
        html += '</tr></thead><tbody>';
        
        students.forEach((student, index) => {
            let absenceCount = 0;
            let excusedCount = 0;
            let presentCount = 0;
            let heldCount = 0;
            
            let rowTsv = [index + 1, student.name];
            let rowHtml = `<tr><td style="padding: 5px;">${index + 1}</td><td style="padding: 5px; font-weight: bold;">${student.name}</td>`;
            
            let dateCellsTsv = [];
            let dateCellsHtml = '';
            
            dates.forEach(date => {
                if(Object.keys(allAttendance[date]).length > 0) {
                     heldCount++;
                }
                const status = allAttendance[date] && allAttendance[date][student.id];
                if (status === 'absent' || status === false) {
                    dateCellsTsv.push('غائب');
                    dateCellsHtml += '<td style="color: #dc2626; padding: 5px;">غائب</td>';
                    absenceCount++;
                } else if (status === 'excused') {
                    dateCellsTsv.push('مجاز');
                    dateCellsHtml += '<td style="color: #d97706; padding: 5px;">مجاز</td>';
                    excusedCount++;
                } else if (status === 'present' || status === true) {
                    dateCellsTsv.push('حاضر');
                    dateCellsHtml += '<td style="color: #16a34a; padding: 5px;">حاضر</td>';
                    presentCount++;
                } else {
                    dateCellsTsv.push('-');
                    dateCellsHtml += '<td style="padding: 5px;">-</td>';
                }
            });
            
            const warningLimit = (typeof WARNING_THRESHOLD !== 'undefined') ? WARNING_THRESHOLD : 3;
            const statusStr = absenceCount >= warningLimit ? 'إنذار' : 'منتظم';
            
            let statusStyle = 'padding: 5px; text-align: center; font-weight: bold; ';
            if (absenceCount >= warningLimit) {
                statusStyle += 'background-color: #fecaca; color: #dc2626;'; // Danger Red
            } else {
                statusStyle += 'background-color: #dcfce7; color: #16a34a;'; // Success Green
            }
            
            const presenceStr = `${presentCount} من ${heldCount}`;
            rowHtml += `<td style="padding: 5px; color: #16a34a;">${presenceStr}</td>`;
            rowHtml += `<td style="padding: 5px; color: #dc2626; text-align: center; font-weight: bold;">${absenceCount}</td>`;
            rowHtml += `<td style="${statusStyle}">${statusStr}</td>`;
            rowHtml += `<td style="padding: 5px;">${excusedCount}</td>`;
            rowHtml += dateCellsHtml + '</tr>';
            
            rowTsv.splice(2, 0, presenceStr, absenceCount, statusStr, excusedCount);
            rowTsv = rowTsv.concat(dateCellsTsv);
            
            tsvLines.push(rowTsv.join('\t'));
            html += rowHtml;
        });
        
        html += '</tbody></table>';
        const clipboardText = tsvLines.join('\n');
        
        const finishExport = () => {
            alert("تم نسخ البيانات والتنسيقات بنجاح!\n\nقم بالذهاب إلى جدولك واضغط (Ctrl+V) للصق البيانات.");
            if (customUrl) {
                window.open(customUrl, '_blank');
            } else {
                window.open('https://sheets.new', '_blank');
            }
        };

        if (window.ClipboardItem) {
            try {
                const htmlBlob = new Blob([html], { type: 'text/html' });
                const textBlob = new Blob([clipboardText], { type: 'text/plain' });
                const clipboardItem = new ClipboardItem({
                    'text/html': htmlBlob,
                    'text/plain': textBlob
                });
                
                navigator.clipboard.write([clipboardItem])
                    .then(finishExport)
                    .catch(err => {
                        console.warn('Rich text copy failed, falling back to plain text', err);
                        navigator.clipboard.writeText(clipboardText).then(finishExport);
                    });
            } catch (e) {
                navigator.clipboard.writeText(clipboardText).then(finishExport);
            }
        } else {
            navigator.clipboard.writeText(clipboardText).then(finishExport);
        }
    }

    static exportGradesToGoogleSheets(students, grades, customUrl) {
        if (!students || students.length === 0) {
            alert('لا توجد بيانات لتصديرها');
            return;
        }

        let html = `
        <table dir="rtl" style="border-collapse: collapse; text-align: center; font-family: Cairo, Arial, sans-serif;">
            <thead>
                <tr>
                    <th rowspan="3" style="border: 1px solid #000; width: 50px;">ت</th>
                    <th rowspan="3" style="border: 1px solid #000; width: 200px;">اسم الطالب</th>
                    <th colspan="7" style="border: 1px solid #000; background-color: #dcfce7; color: #166534;">Formative Assessment</th>
                    <th colspan="3" style="border: 1px solid #000; background-color: #ffedd5; color: #9a3412;">Summative</th>
                    <th rowspan="3" style="border: 1px solid #000; background-color: #dbeafe; color: #1e40af;">Final (100%)</th>
                    <th rowspan="3" style="border: 1px solid #000;">الملاحظات</th>
                </tr>
                <tr>
                    <!-- Formative -->
                    <th rowspan="2" style="border: 1px solid #000; background-color: #dcfce7; color: #166534; padding: 10px;">Quizzes 10%</th>
                    <th rowspan="2" style="border: 1px solid #000; background-color: #dcfce7; color: #166534; padding: 10px;">Assignment 10%</th>
                    <th rowspan="2" style="border: 1px solid #000; background-color: #dcfce7; color: #166534; padding: 10px;">Lab 10%</th>
                    <th rowspan="2" style="border: 1px solid #000; background-color: #dcfce7; color: #166534; padding: 10px;">Practical 10%</th>
                    <th rowspan="2" style="border: 1px solid #000; background-color: #dcfce7; color: #166534; padding: 10px;">Report 10%</th>
                    <th rowspan="2" style="border: 1px solid #000; background-color: #dcfce7; color: #166534; padding: 10px;">Seminar 10%</th>
                    <th rowspan="2" style="border: 1px solid #000; background-color: #dcfce7; color: #166534; font-weight: bold; padding: 10px;">Formative (40%)</th>
                    <!-- Summative -->
                    <th rowspan="2" style="border: 1px solid #000; background-color: #ffedd5; color: #9a3412; padding: 10px;">Mid Exam (10%)</th>
                    <th colspan="2" style="border: 1px solid #000; background-color: #ffedd5; color: #9a3412;">Final Exam (50%)</th>
                </tr>
                <tr>
                    <th style="border: 1px solid #000; background-color: #ffedd5; color: #9a3412; padding: 10px;">Theoretical (30%)</th>
                    <th style="border: 1px solid #000; background-color: #ffedd5; color: #9a3412; padding: 10px;">Practical (20%)</th>
                </tr>
            </thead>
            <tbody>
        `;

        let tsvLines = [];
        // TSV Headers
        tsvLines.push(['ت', 'اسم الطالب', 'Quizzes 10%', 'Assignment 10%', 'Lab 10%', 'Practical 10%', 'Report 10%', 'Seminar 10%', 'Formative (40%)', 'Mid Exam (10%)', 'Theoretical (30%)', 'Practical (20%)', 'Final (100%)', 'الملاحظات'].join('\t'));

        students.forEach((student, index) => {
            const g = grades[student.id] || {};
            
            const qz = g.quizzes !== undefined ? g.quizzes : '';
            const asn = g.assignment !== undefined ? g.assignment : '';
            const lab = g.lab !== undefined ? g.lab : '';
            const prac = g.practical !== undefined ? g.practical : '';
            const rep = g.report !== undefined ? g.report : '';
            const sem = g.seminar !== undefined ? g.seminar : '';
            const form = g.formative !== undefined ? g.formative : 0;
            const formStyle = form < 20
                ? 'background-color: #fecaca; color: #dc2626;'
                : 'background-color: #dcfce7;';
            
            const mid = g.midExam !== undefined ? g.midExam : '';
            const fTheo = g.finalTheoretical !== undefined ? g.finalTheoretical : '';
            const fPrac = g.finalPractical !== undefined ? g.finalPractical : '';
            const final = g.final !== undefined ? g.final : 0;
            const finalStyle = final < 50
                ? 'background-color: #fecaca; color: #dc2626;'
                : 'background-color: #dbeafe;';
            const notes = g.notes || '';

            html += `
                <tr>
                    <td style="border: 1px solid #000;">${index + 1}</td>
                    <td style="border: 1px solid #000; white-space: nowrap;"><strong>${student.name}</strong></td>
                    <td style="border: 1px solid #000;">${qz}</td>
                    <td style="border: 1px solid #000;">${asn}</td>
                    <td style="border: 1px solid #000;">${lab}</td>
                    <td style="border: 1px solid #000;">${prac}</td>
                    <td style="border: 1px solid #000;">${rep}</td>
                    <td style="border: 1px solid #000;">${sem}</td>
                    <td style="border: 1px solid #000; ${formStyle} font-weight: bold;">${form}</td>
                    
                    <td style="border: 1px solid #000;">${mid}</td>
                    <td style="border: 1px solid #000;">${fTheo}</td>
                    <td style="border: 1px solid #000;">${fPrac}</td>
                    
                    <td style="border: 1px solid #000; ${finalStyle} font-weight: bold;">${final}</td>
                    <td style="border: 1px solid #000;">${notes}</td>
                </tr>
            `;

            tsvLines.push([
                index + 1,
                student.name,
                qz, asn, lab, prac, rep, sem, form,
                mid, fTheo, fPrac,
                final, notes
            ].join('\t'));
        });

        html += '</tbody></table>';
        const clipboardText = tsvLines.join('\n');

        const finishExport = () => {
            alert("تم نسخ البيانات والتنسيقات بنجاح!\n\nقم بالذهاب إلى جدولك واضغط (Ctrl+V) للصق البيانات.");
            if (customUrl) {
                window.open(customUrl, '_blank');
            } else {
                window.open('https://sheets.new', '_blank');
            }
        };

        if (window.ClipboardItem) {
            try {
                const htmlBlob = new Blob([html], { type: 'text/html' });
                const textBlob = new Blob([clipboardText], { type: 'text/plain' });
                const clipboardItem = new ClipboardItem({
                    'text/html': htmlBlob,
                    'text/plain': textBlob
                });
                
                navigator.clipboard.write([clipboardItem])
                    .then(finishExport)
                    .catch(err => {
                        console.warn('Rich text copy failed, falling back to plain text', err);
                        navigator.clipboard.writeText(clipboardText).then(finishExport);
                    });
            } catch (e) {
                navigator.clipboard.writeText(clipboardText).then(finishExport);
            }
        } else {
            navigator.clipboard.writeText(clipboardText).then(finishExport);
        }
    }

    static exportFinalGradesToGoogleSheets(students, grades, customUrl = '', mode = 'both') {
        if (!students || students.length === 0) {
            alert('لا توجد بيانات لتصديرها');
            return;
        }

        let headerHtml = `
            <th style="border: 1px solid #000; width: 50px; background-color: #f3f4f6; padding: 8px;">ت</th>
            <th style="border: 1px solid #000; width: 220px; background-color: #f3f4f6; padding: 8px;">اسم الطالب</th>
        `;
        let tsvHeaders = ['ت', 'اسم الطالب'];

        if (mode === 'both') {
            headerHtml += `
                <th style="border: 1px solid #000; width: 140px; background-color: #dcfce7; color: #166534; padding: 8px;">الدرجة من 40</th>
                <th style="border: 1px solid #000; width: 140px; background-color: #ffedd5; color: #9a3412; padding: 8px;">درجة المد</th>
            `;
            tsvHeaders.push('الدرجة من 40', 'درجة المد');
        } else if (mode === 'formative40') {
            headerHtml += `<th style="border: 1px solid #000; width: 150px; background-color: #dcfce7; color: #166534; padding: 8px;">الدرجة من 40</th>`;
            tsvHeaders.push('الدرجة من 40');
        } else if (mode === 'mid') {
            headerHtml += `<th style="border: 1px solid #000; width: 150px; background-color: #ffedd5; color: #9a3412; padding: 8px;">درجة المد</th>`;
            tsvHeaders.push('درجة المد');
        } else {
            headerHtml += `<th style="border: 1px solid #000; width: 150px; background-color: #dbeafe; color: #1e40af; padding: 8px;">الدرجة النهائية</th>`;
            tsvHeaders.push('الدرجة النهائية');
        }

        let html = `
        <table dir="rtl" style="border-collapse: collapse; text-align: center; font-family: Cairo, Arial, sans-serif;">
            <thead>
                <tr>
                    ${headerHtml}
                </tr>
            </thead>
            <tbody>
        `;

        let tsvLines = [tsvHeaders.join('\t')];

        students.forEach((student, index) => {
            const g = grades[student.id] || {};
            const form40 = g.formative !== undefined ? g.formative : 0;
            const midVal = (g.midExam !== undefined && g.midExam !== null && g.midExam !== '') ? g.midExam : '';
            const final = g.final !== undefined ? g.final : 0;

            const formStyle = form40 < 20
                ? 'background-color: #fecaca; color: #dc2626;'
                : 'background-color: #dcfce7; color: #166534;';
            const midStyle = (midVal !== '' && parseFloat(midVal) < 5)
                ? 'background-color: #fecaca; color: #dc2626;'
                : 'background-color: #ffedd5; color: #9a3412;';
            const finalStyle = final < 50
                ? 'background-color: #fecaca; color: #dc2626;'
                : 'background-color: #dbeafe; color: #1e40af;';

            let cellsHtml = '';
            let rowTsv = [index + 1, student.name];

            if (mode === 'both') {
                cellsHtml = `
                    <td style="border: 1px solid #000; padding: 6px; ${formStyle} font-weight: bold;">${form40}</td>
                    <td style="border: 1px solid #000; padding: 6px; ${midStyle} font-weight: bold;">${midVal}</td>
                `;
                rowTsv.push(form40, midVal);
            } else if (mode === 'formative40') {
                cellsHtml = `<td style="border: 1px solid #000; padding: 6px; ${formStyle} font-weight: bold;">${form40}</td>`;
                rowTsv.push(form40);
            } else if (mode === 'mid') {
                cellsHtml = `<td style="border: 1px solid #000; padding: 6px; ${midStyle} font-weight: bold;">${midVal}</td>`;
                rowTsv.push(midVal);
            } else {
                cellsHtml = `<td style="border: 1px solid #000; padding: 6px; ${finalStyle} font-weight: bold;">${final}</td>`;
                rowTsv.push(final);
            }

            html += `
                <tr>
                    <td style="border: 1px solid #000; padding: 6px;">${index + 1}</td>
                    <td style="border: 1px solid #000; padding: 6px; white-space: nowrap;"><strong>${student.name}</strong></td>
                    ${cellsHtml}
                </tr>
            `;

            tsvLines.push(rowTsv.join('\t'));
        });

        html += '</tbody></table>';
        const clipboardText = tsvLines.join('\n');

        const finishExport = () => {
            alert("تم نسخ أسماء الطلبة والدرجات النهائية بنجاح!\n\nقم بالذهاب إلى جدولك واضغط (Ctrl+V) للصق البيانات.");
            if (customUrl) {
                window.open(customUrl, '_blank');
            } else {
                window.open('https://sheets.new', '_blank');
            }
        };

        const legacyCopy = () => {
            const ta = document.createElement('textarea');
            ta.value = clipboardText;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            let ok = false;
            try { ok = document.execCommand('copy'); } catch (e) {}
            document.body.removeChild(ta);
            if (ok) finishExport();
            else alert('تعذر النسخ إلى الحافظة.');
        };

        const plainCopy = () => {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(clipboardText).then(finishExport).catch(legacyCopy);
            } else {
                legacyCopy();
            }
        };

        if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
            try {
                const htmlBlob = new Blob([html], { type: 'text/html' });
                const textBlob = new Blob([clipboardText], { type: 'text/plain' });
                const clipboardItem = new ClipboardItem({
                    'text/html': htmlBlob,
                    'text/plain': textBlob
                });

                navigator.clipboard.write([clipboardItem])
                    .then(finishExport)
                    .catch(err => {
                        console.warn('Rich text copy failed, falling back to plain text', err);
                        plainCopy();
                    });
            } catch (e) {
                plainCopy();
            }
        } else {
            plainCopy();
        }
    }
}

window.ExcelService = ExcelService;
