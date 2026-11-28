package nl.rsecure.charactercreator;

import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.graphics.pdf.PdfDocument;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.text.TextUtils;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.io.OutputStream;
import java.util.Arrays;
import java.util.List;

final class CharacterSheetPdf {
    private static final int WIDTH = 595;
    private static final int HEIGHT = 842;
    private static final int MARGIN = 32;
    private static final int CONTENT_WIDTH = WIDTH - 2 * MARGIN;
    private static final int BOTTOM = HEIGHT - 49;
    private static final int TOP = 133;
    private static final int GAP = 11;
    private static final int INK = 0xff202732;
    private static final int SUBTLE = 0xff54606f;
    private static final int LINE = 0xffa5afbd;
    private static final int TINT = 0xffeef1f5;
    private static final int ACCENT = 0xff57442f;

    private final PdfDocument document = new PdfDocument();
    private final JSONObject sheet;
    private final Paint shape = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final TextPaint body = textPaint(10, Typeface.DEFAULT, INK);
    private int pageNumber;

    private CharacterSheetPdf(JSONObject sheet) {
        this.sheet = sheet;
    }

    static void write(JSONObject sheet, OutputStream output) throws IOException {
        CharacterSheetPdf renderer = new CharacterSheetPdf(sheet);
        try {
            renderer.draw();
            renderer.document.writeTo(output);
        } finally {
            renderer.document.close();
        }
    }

    private void draw() {
        drawSection("Character", TOP + 145, new int[]{258, 262},
                column(box("Skills", "skills", 11), box("Saving throw proficiencies", "saves", 6),
                        box("Conditions", "conditions", 8)),
                column(box("Features & traits", "features", 14), blank("Combat notes", 15)));
        drawSection("Equipment & background", TOP, new int[]{309, 211},
                column(box("Inventory", "inventory", 30), box("Currency", "coins", 6)),
                column(box("Background & experience", "background", 14), blank("Character notes", 23)));
        JSONArray groups = sheet.optJSONArray("spellGroups");
        drawSection("Spellbook", TOP, new int[]{170, 170, 169},
                column(spells(groups, 0), spells(groups, 1), spells(groups, 2), spells(groups, 3)),
                column(spells(groups, 4), spells(groups, 5), spells(groups, 6)),
                column(spells(groups, 7), spells(groups, 8), spells(groups, 9)));
    }

    private void drawSection(String title, int firstTop, int[] widths, Column... columns) {
        boolean first = true;
        do {
            PdfDocument.Page page = newPage(first ? title : title + " · continued");
            try {
                Canvas canvas = page.getCanvas();
                if (first && firstTop > TOP) {
                    drawTiles(canvas, sheet.optJSONArray("abilities"), TOP, 65);
                    drawTiles(canvas, sheet.optJSONArray("combat"), TOP + 76, 56);
                }
                int x = MARGIN;
                for (int i = 0; i < columns.length; i++) {
                    columns[i].draw(canvas, x, first ? firstTop : TOP, widths[i]);
                    x += widths[i] + GAP;
                }
                first = false;
            } finally {
                document.finishPage(page);
            }
        } while (Arrays.stream(columns).anyMatch(column -> !column.complete()));
    }

    private PdfDocument.Page newPage(String section) {
        PdfDocument.Page page = document.startPage(new PdfDocument.PageInfo.Builder(WIDTH, HEIGHT, ++pageNumber).create());
        Canvas canvas = page.getCanvas();
        fill(canvas, MARGIN, 30, WIDTH - MARGIN, 81, 7, TINT);
        fill(canvas, MARGIN, 30, MARGIN + 5, 81, 2, ACCENT);
        label(canvas, sheet.optString("name", "Character"), MARGIN + 15, 64, 26, Typeface.DEFAULT_BOLD, INK, CONTENT_WIDTH - 30);
        label(canvas, sheet.optString("summary"), MARGIN, 100, 10, Typeface.DEFAULT, SUBTLE, CONTENT_WIDTH);
        label(canvas, section, MARGIN, 121, 12, Typeface.DEFAULT_BOLD, ACCENT, CONTENT_WIDTH);
        strokeLine(canvas, MARGIN, HEIGHT - 37, WIDTH - MARGIN, HEIGHT - 37);
        label(canvas, "CHARACTER CREATOR", MARGIN, HEIGHT - 22, 8, Typeface.DEFAULT_BOLD, SUBTLE, CONTENT_WIDTH);
        label(canvas, String.valueOf(pageNumber), WIDTH - MARGIN - 28, HEIGHT - 22, 8, Typeface.DEFAULT, SUBTLE, 28);
        return page;
    }

    private void drawTiles(Canvas canvas, JSONArray array, int y, int height) {
        if (array == null || array.length() == 0) return;
        int width = (CONTENT_WIDTH - (array.length() - 1) * GAP) / array.length();
        for (int i = 0; i < array.length(); i++) {
            JSONObject tile = array.optJSONObject(i);
            if (tile == null) continue;
            int x = MARGIN + i * (width + GAP);
            border(canvas, x, y, x + width, y + height, 6);
            label(canvas, tile.optString("label"), x + 9, y + 15, 8, Typeface.DEFAULT_BOLD, SUBTLE, width - 18);
            label(canvas, tile.optString("value", "—"), x + 9, y + 36, 17, Typeface.DEFAULT_BOLD, INK, width - 18);
            label(canvas, tile.optString("detail"), x + 9, y + height - 8, 9, Typeface.DEFAULT, ACCENT, width - 18);
        }
    }

    private Box box(String title, String field, int rows) {
        return new Box(title, sheet.optJSONArray(field), rows);
    }

    private Box blank(String title, int rows) {
        return new Box(title, null, rows);
    }

    private Box spells(JSONArray groups, int index) {
        int rows = index < 4 ? 7 : 11;
        JSONObject group = groups == null ? null : groups.optJSONObject(index);
        return group == null ? blank(index == 0 ? "Cantrips" : "Level " + index, rows)
                : new Box(group.optString("title"), group.optJSONArray("lines"), rows);
    }

    private Column column(Box... boxes) {
        return new Column(Arrays.asList(boxes));
    }

    private final class Column {
        private final List<Box> boxes;
        private int index;

        Column(List<Box> boxes) {
            this.boxes = boxes;
        }

        boolean complete() {
            return index == boxes.size();
        }

        void draw(Canvas canvas, int x, int y, int width) {
            while (!complete() && BOTTOM - y >= 56) {
                Box box = boxes.get(index);
                y = box.draw(canvas, x, y, width) + GAP;
                if (!box.complete()) break;
                index++;
            }
        }
    }

    private final class Box {
        private final String title;
        private final String text;
        private int blankRows;
        private StaticLayout layout;
        private int nextLine;
        private boolean continued;

        Box(String title, JSONArray lines, int minimumRows) {
            this.title = title;
            StringBuilder content = new StringBuilder();
            int count = lines == null ? 0 : lines.length();
            for (int i = 0; i < count; i++) {
                if (i > 0) content.append('\n');
                content.append(lines.optString(i));
            }
            text = content.toString();
            blankRows = Math.max(0, minimumRows - count);
        }

        boolean complete() {
            return (layout == null || nextLine >= layout.getLineCount()) && blankRows == 0;
        }

        int draw(Canvas canvas, int x, int y, int width) {
            if (layout == null && !text.isEmpty()) {
                layout = StaticLayout.Builder.obtain(text, 0, text.length(), body, width - 20)
                        .setIncludePad(false).setLineSpacing(3, 1).build();
            }
            int contentTop = y + 31;
            int textHeight = 0;
            int firstLine = nextLine;
            if (layout != null && firstLine < layout.getLineCount()) {
                int offset = layout.getLineTop(firstLine);
                while (nextLine < layout.getLineCount()
                        && layout.getLineBottom(nextLine) - offset <= BOTTOM - contentTop - 9) nextLine++;
                textHeight = layout.getLineTop(nextLine) - offset;
                canvas.save();
                canvas.clipRect(x + 9, contentTop, x + width - 9, contentTop + textHeight);
                canvas.translate(x + 10, contentTop - offset);
                layout.draw(canvas);
                canvas.restore();
            }
            int cursor = contentTop + textHeight;
            if (layout == null || nextLine == layout.getLineCount()) {
                while (blankRows > 0 && cursor + 23 <= BOTTOM) {
                    cursor += 14;
                    strokeLine(canvas, x + 10, cursor, x + width - 10, cursor);
                    blankRows--;
                }
            }
            int bottom = cursor + 9;
            fill(canvas, x + 1, y + 1, x + width - 1, y + 24, 5, TINT);
            border(canvas, x, y, x + width, bottom, 6);
            label(canvas, continued ? title + " · continued" : title, x + 10, y + 16,
                    10, Typeface.DEFAULT_BOLD, INK, width - 20);
            continued = true;
            return bottom;
        }
    }

    private static TextPaint textPaint(float size, Typeface typeface, int color) {
        TextPaint paint = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        paint.setTextSize(size);
        paint.setTypeface(typeface);
        paint.setColor(color);
        return paint;
    }

    private void label(Canvas canvas, String value, int x, int y, int size, Typeface face, int color, int maxWidth) {
        TextPaint paint = textPaint(size, face, color);
        canvas.drawText(TextUtils.ellipsize(value, paint, maxWidth, TextUtils.TruncateAt.END).toString(), x, y, paint);
    }

    private void fill(Canvas canvas, int left, int top, int right, int bottom, int radius, int color) {
        shape.setStyle(Paint.Style.FILL);
        shape.setColor(color);
        canvas.drawRoundRect(left, top, right, bottom, radius, radius, shape);
    }

    private void border(Canvas canvas, int left, int top, int right, int bottom, int radius) {
        shape.setStyle(Paint.Style.STROKE);
        shape.setColor(LINE);
        shape.setStrokeWidth(0.8f);
        canvas.drawRoundRect(left, top, right, bottom, radius, radius, shape);
    }

    private void strokeLine(Canvas canvas, int x1, int y, int x2, int bottom) {
        shape.setStyle(Paint.Style.STROKE);
        shape.setColor(LINE);
        shape.setStrokeWidth(0.55f);
        canvas.drawLine(x1, y, x2, bottom, shape);
    }
}
