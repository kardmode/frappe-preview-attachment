frappe.provide("frappe.ui.form");
import hljs from './highlight/es/highlight.min.js';

frappe.ui.form.Attachments = class Attachments extends frappe.ui.form.Attachments {
    constructor(...args) {
        super(...args);
    }

    make() {
        super.make()
        this.add_attachment_wrapper = this.parent.find(".attachments-actions");
    }
    add_attachment(attachment) {
        super.add_attachment(attachment);

        // Get the necessary data
        const file_name = attachment.file_name;
        const file_url = this.get_file_url(attachment);

        // Add logic to modify the rendered attachment row
        const attachment_row = this.add_attachment_wrapper.next().find(`a[href="${file_url}"]`).closest('.attachment-row');
        if (attachment_row.length) {

            // Add a preview and side-peek button
            // Add a compact preview button group
            const preview_button = `
                <div class="attachment-btn-group">
                    <button class="btn btn-xs btn-secondary preview-btn"
                        data-file-url="${frappe.utils.escape_html(file_url)}"
                        title="Preview">
                        <i class="octicon octicon-eye-unwatch"></i>
                    </button>
                    <button class="btn btn-xs btn-secondary peek-btn"
                        data-file-url="${frappe.utils.escape_html(file_url)}"
                        title="Side Peek">
                        <i class="octicon octicon-browser"></i>
                    </button>
                </div>`;

            // Create jQuery element and prepend to the attachment row
            const $btn_group = $(preview_button);
            attachment_row.find('.data-pill').prepend($btn_group);

            // Click events
            $btn_group.find('.preview-btn').on('click', (e) => {
                e.preventDefault(); e.stopPropagation();
                this.preview_attachment(file_url, file_name, false, attachment.name);
            });

            $btn_group.find('.peek-btn').on('click', (e) => {
                e.preventDefault(); e.stopPropagation();
                this.preview_attachment(file_url, file_name, true, attachment.name);
            });
        }
    }

    // Handle preview (Modal or Side Peek)
    preview_attachment(file_url, file_name, is_peek = false, file_id = null) {
        let me = this;

        // Close any existing side peeks before opening a new one
        if (is_peek) {
            $('.side-peek-dialog').remove();
            $('body').removeClass('side-peek-open');
        }

        // The sidebar puts each attachment above the previous one, so reverse the list: 1 is the top row
        const attachments = this.get_attachments().slice().reverse();
        let current_index = attachments.findIndex(a => a.name === file_id);
        if (current_index === -1) {
            current_index = attachments.findIndex(a => a.file_url === file_url || a.file_name === file_name);
        }
        if (current_index === -1) {
            attachments.unshift({ file_url, file_name });
            current_index = 0;
        }

        const dialog = new frappe.ui.Dialog({
            title: __("Preview"),
            size: 'large',
            fields: [{ fieldtype: 'HTML', fieldname: 'preview_area' }],
            primary_action_label: __("Close"),
            primary_action() {
                dialog.hide();
            },
            on_hide() {
                me.action_to_close_remove_modal(dialog);
            }
        });

        // Set up layout
        dialog.$wrapper.addClass('preview-attachment-dialog');
        if (is_peek) dialog.$wrapper.addClass('side-peek-dialog');
        const preview_area = dialog.fields_dict.preview_area.$wrapper;

        // Controls sit beside the close button, outside the title, so they stay put when the title changes
        const $controls = $(`
            <div class="preview-controls">
                <button type="button" class="nav-btn delete-file" title="${__("Delete Attachment")}">
                    ${frappe.utils.icon("delete", "sm")}
                </button>
                <div class="preview-navigation">
                    <button type="button" class="nav-btn prev-file" title="${__("Previous")} (←)"><i class="octicon octicon-chevron-left"></i></button>
                    <span class="nav-count"></span>
                    <button type="button" class="nav-btn next-file" title="${__("Next")} (→)"><i class="octicon octicon-chevron-right"></i></button>
                </div>
            </div>`).prependTo(dialog.header.find('.modal-actions'));

        const render_current = () => {
            const att = attachments[current_index];
            const url = this.get_file_url(att);
            const name = frappe.utils.escape_html(att.file_name || url);
            const ext = url.split('?')[0].split('.').pop().toLowerCase();

            dialog.set_title(`<span class="preview-title-text" title="${name}">${__("Preview")}: ${name}</span>`);
            $controls.find('.nav-count').text(`${current_index + 1} / ${attachments.length}`);
            $controls.find('.preview-navigation').toggle(attachments.length > 1);
            $controls.find('.delete-file').toggle(Boolean(att.name) && this.can_delete_from_preview());

            // A fresh container per file, so a slow text/CSV load can't overwrite the file shown after it
            this.render_preview_content($('<div>').appendTo(preview_area.empty()), url, ext);
        };

        const navigate = (step) => {
            if (attachments.length <= 1) return;
            current_index = (current_index + step + attachments.length) % attachments.length;
            render_current();
        };

        $controls.on('mousedown', (e) => e.stopPropagation()); // don't start dragging the dialog
        $controls.find('.prev-file').on('click', () => navigate(-1));
        $controls.find('.next-file').on('click', () => navigate(1));
        $controls.find('.delete-file').on('click', () => {
            const att = attachments[current_index];
            const name = frappe.utils.escape_html(att.file_name || att.file_url);
            frappe.confirm(__("Are you sure you want to delete the attachment?") + `<br><b>${name}</b>`, () => {
                const $delete = $controls.find('.delete-file').prop('disabled', true);
                this.remove_attachment(att.name, () => {
                    const index = attachments.indexOf(att);
                    if (index === -1) return;
                    const was_current = index === current_index;
                    attachments.splice(index, 1);
                    if (!attachments.length) {
                        dialog.hide();
                        return;
                    }
                    if (index < current_index) current_index--;
                    current_index = Math.min(current_index, attachments.length - 1);
                    if (was_current) {
                        render_current();
                    } else {
                        $controls.find('.nav-count').text(`${current_index + 1} / ${attachments.length}`);
                        $controls.find('.preview-navigation').toggle(attachments.length > 1);
                    }
                }).always(() => $delete.prop('disabled', false));
            });
        });

        // Left / right arrow keys, unless another dialog is on top or the key is needed where the focus is
        $(document).off('keydown.preview_attachment_nav').on('keydown.preview_attachment_nav', (e) => {
            if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
            if (e.ctrlKey || e.altKey || e.shiftKey || e.metaKey || window.cur_dialog !== dialog) return;
            if ($(e.target).closest('input, textarea, select, audio, video, [contenteditable="true"]').length) return;
            e.preventDefault();
            navigate(e.key === 'ArrowLeft' ? -1 : 1);
        });

        render_current();

        dialog.show();

        if (is_peek) {
            $('body').addClass('side-peek-open');
            // Remove backdrop and prevent dialog from blocking interactions
            setTimeout(() => {
                const $backdrop = $('.modal-backdrop');
                if ($backdrop.length) $backdrop.remove();
                dialog.$wrapper.css('pointer-events', 'none'); 
                dialog.$wrapper.find('.modal-dialog').css('pointer-events', 'auto');
            }, 100);
            setTimeout(() => dialog.$wrapper.addClass('show'), 10);
        } else {
            this.enable_resizable_dialog(dialog);
        }

        this.additional_actions(dialog);
    }

    // Same rule as the delete (x) in the sidebar; can_delete_attachment only exists from v15
    can_delete_from_preview() {
        if (this.can_delete_attachment) return this.can_delete_attachment();
        return frappe.model.can_write(this.frm.doctype, this.frm.name);
    }

    render_preview_content(preview_area, file_url, file_extension) {
        // Render the file based on its type
        if (['jpg', 'jpeg', 'png', 'gif'].includes(file_extension)) {
            preview_area.html(`<img src="${frappe.utils.escape_html(file_url)}" class="preview-content" style="width: 100%; height: auto; max-height: 100%;">`);
        } else if (file_extension === 'pdf') {
            preview_area.html(`
                <iframe src="${frappe.utils.escape_html(file_url)}"
                    class="resizable-preview"
                    style="width: 100%; height: 700px; border: none;">
                </iframe>
            `);
        } else if (['txt', 'xml'].includes(file_extension)) {
            fetch(file_url)
                .then(response => response.text())
                .then(data => {
                    const language = file_extension === 'xml' ? 'xml' : 'plaintext';
                    preview_area.html(`<pre style='height: 100%; width:100%'><code class="hljs ${language}">${frappe.utils.escape_html(data)}</code></pre>`);
                    hljs.highlightAll();
                })
                .catch(error => {
                    preview_area.html(`<p>Failed to load the file content. ${error}</p>`);
                });
        } else if (file_extension === 'json') {
            const syntaxHighlight = (json) => {
                json = JSON.stringify(json, undefined, 4);
                return json.replace(
                    /("(\\u[\da-fA-F]{4}|\\[^u]|[^\\"])*"(:)?|\b(true|false|null)\b|\b-?\d+(\.\d*)?([eE][+-]?\d+)?\b)/g,
                    (match) => {
                        let cls = 'number';
                        if (/^"/.test(match)) {
                            cls = /:$/.test(match) ? 'key' : 'string';
                        } else if (/true|false/.test(match)) {
                            cls = 'boolean';
                        } else if (/null/.test(match)) {
                            cls = 'null';
                        }
                        return `<span class="${cls}">${frappe.utils.escape_html(match)}</span>`;
                    }
                );
            };

            fetch(file_url)
                .then(response => response.json())
                .then(data => {
                    const formattedJson = JSON.stringify(data, null, 4);
                    preview_area.html(`
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                            <strong style="font-size: 16px;">JSON Preview</strong>
                            <button class="btn btn-primary btn-sm copy-json-btn">Copy</button>
                        </div>
                        <pre class="json-preview-content">${syntaxHighlight(data)}</pre>
                    `);
                    preview_area.find('.copy-json-btn').on('click', () => {
                        frappe.utils.copy_to_clipboard(formattedJson);
                        frappe.show_alert({message: __('JSON copied to clipboard!'), indicator: 'green'});
                    });
                })
                .catch(error => {
                    preview_area.html(`<p>Failed to load JSON content. ${error}</p>`);
                });
        } else if (file_extension === 'csv') {
            this.render_csv_preview(preview_area, file_url);
        } else if (['mp4', 'avi', 'mov', 'webm'].includes(file_extension)) {
            preview_area.html(`
                <video controls class="preview-content" style="width: 100%;">
                    <source src="${frappe.utils.escape_html(file_url)}" type="video/${file_extension}">
                </video>
            `);
        } else if (file_extension === 'mp3') {
            preview_area.html(`
                <audio controls class="preview-content" style="width: 100%;">
                    <source src="${frappe.utils.escape_html(file_url)}" type="audio/mpeg">
                </audio>
            `);
        } else if (file_url.includes('google.com')) {
            preview_area.html(`
                <iframe src="${frappe.utils.escape_html(file_url)}?embedded=true" class="google-docs-preview" style="width: 100%; height: 600px; border: none;" allowfullscreen></iframe>
            `);
        } else {
            preview_area.html('<p>Preview not supported for this file type.</p>');
        }
    }

    render_csv_preview(preview_area, file_url) {
        fetch(file_url)
            .then(response => response.text())
            .then(data => {
                const rows = data.split(/\r?\n/).filter(row => row.trim() !== "");
                if (rows.length === 0) {
                    preview_area.html('<p>CSV file is empty.</p>');
                    return;
                }

                const parseCSVLine = (text) => {
                    const regex = /,(?=(?:(?:[^"]*"){2})*[^"]*$)/;
                    return text.split(regex).map(col => col.replace(/^"|"$/g, '').trim());
                };

                const all_data = rows.map(parseCSVLine);
                const page_size = 50;
                let current_page = 0;
                const total_pages = Math.ceil((all_data.length - 1) / page_size);

                const render_page = (page) => {
                    const start = (page * page_size) + 1; // Skip header
                    const end = Math.min(start + page_size, all_data.length);
                    const page_data = all_data.slice(start, end);
                    const header = all_data[0];

                    let html = `
                        <div class="csv-preview-container">
                            <div class="csv-table-wrapper">
                                <table class="table table-bordered csv-table">
                                    <thead>
                                        <tr>${header.map(h => `<th>${frappe.utils.escape_html(h)}</th>`).join('')}</tr>
                                    </thead>
                                    <tbody>
                                        ${page_data.map(row => `<tr>${row.map(c => `<td>${frappe.utils.escape_html(c)}</td>`).join('')}</tr>`).join('')}
                                    </tbody>
                                </table>
                            </div>
                            <div class="csv-pagination">
                                <span class="text-muted small">Showing ${start} to ${end - 1} of ${all_data.length - 1} rows</span>
                                <div class="btn-group">
                                    <button class="btn btn-xs btn-default prev-page" ${page === 0 ? 'disabled' : ''}>Prev</button>
                                    <button class="btn btn-xs btn-default next-page" ${page >= total_pages - 1 ? 'disabled' : ''}>Next</button>
                                </div>
                            </div>
                        </div>
                    `;

                    preview_area.html(html);

                    preview_area.find('.prev-page').on('click', () => {
                        current_page--;
                        render_page(current_page);
                    });
                    preview_area.find('.next-page').on('click', () => {
                        current_page++;
                        render_page(current_page);
                    });
                };

                render_page(current_page);
            })
            .catch(error => {
                preview_area.html(`<p>Failed to load CSV content. ${error}</p>`);
            });
    }

    enable_resizable_dialog(dialog) {
        const dialog_wrapper = dialog.$wrapper;
        // Add resizable styles to the modal body
        const modal_body = dialog_wrapper.find('.modal-body');
        const iframe = modal_body.find('.google-docs-preview');
        const modal_content = dialog_wrapper.find('.modal-content');
        // Resize dialog-box
        modal_content.css({
            resize: 'both',
            overflow: 'auto',
        });

        // Listen for resize events and adjust the iframe height dynamically for google-doc
        modal_body.on('mousemove mouseup', function () {
            const bodyWidth = modal_body.width();
            const bodyHeight = modal_body.height();

            // Adjust iframe size to match modal body dimensions
            iframe.css({
                width: `${bodyWidth}px`,
                height: `${bodyHeight}px`
            });
        });
        // Make dialog moveable
        this.dialog_draggable(dialog);
    }

    dialog_draggable(dialog) {
        const dialog_wrapper = dialog.$wrapper;
        const modal_content = dialog_wrapper.find('.modal-content');
        const modal_header = modal_content.find('.modal-header');
        // Apply resizable styles to the modal content
        modal_content.css({
            position: 'absolute', // Required for moving
        });

        // Enable dragging functionality
        let isDragging = false;
        let startX, startY, startLeft, startTop;

        modal_header.css({
            cursor: 'move' // Visual cue for draggable area
        });

        // Mouse down on the header starts the dragging
        modal_header.on('mousedown', (e) => {
            isDragging = true;
            startX = e.clientX;
            startY = e.clientY;
            // Get current positions based on styles to avoid document offset jumps
            startLeft = parseFloat(modal_content.css('left')) || 0;
            startTop = parseFloat(modal_content.css('top')) || 0;
            modal_content.css('z-index', 1050);
        });

        // Mouse move moves the dialog
        $(document).on('mousemove.preview_attachment_drag', (e) => {
            if (isDragging) {
                const dx = e.clientX - startX;
                const dy = e.clientY - startY;
                modal_content.css({
                    left: startLeft + dx + 'px',
                    top: startTop + dy + 'px'
                });
            }
        });

        // Mouse up ends the dragging
        $(document).on('mouseup.preview_attachment_drag', () => {
            isDragging = false;
        });
    }

    additional_actions(dialog) {
        // No longer need to manually bind close button as on_hide handles it all
    }

    // Pause videos or reset iframe when dialog is closed
    action_to_close_remove_modal(dialog) {
        const dialog_wrapper = dialog.$wrapper;
        
        // Stop media playback (audio and video)
        dialog_wrapper.find('audio, video').each(function () {
            this.pause();
            this.currentTime = 0;
        });

        // Hide with animation if it's a peek
        if (dialog_wrapper.hasClass('side-peek-dialog')) {
            dialog_wrapper.removeClass('show');
            setTimeout(() => {
                dialog_wrapper.remove();
                $('body').removeClass('side-peek-open');
                $(".modal-backdrop").remove();
            }, 300);
        } else {
            dialog_wrapper.remove();
            $(".modal-backdrop").remove();
        }

        $(document).off('.preview_attachment_drag').off('.preview_attachment_nav');
    }
}
